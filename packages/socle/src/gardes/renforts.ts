import { and, eq, sql, type SQL } from 'drizzle-orm';
import type { Base } from '../base.ts';
import { aLeDroit, type Acteur } from '../droits.ts';
import { DonneeInvalide, RefusDroit } from '../erreurs.ts';
import { ligneJournalSi } from '../journal.ts';
import { mettreEnFile } from '../notifications.ts';
import type { Periode, Reglage } from '../planning/calendrier.ts';
import { dAstreinte, lireContexte, morceaux, peutRemplacer, sansEngagement, disponible, valide, valideurs, type Contexte } from '../remplacements/contexte.ts';
import { chevauche, dePlage, heure, jourEnLettres, reunir, texteTranche, tranchesDe } from '../remplacements/tranches.ts';
import { exigerDateHeure, existeAParis, instantDeParis } from '../dates.ts';
import { enVacances } from '../planning/plages.ts';
import { equipeAuMoment } from '../planning/calendrier.ts';
import { journal, renfortGarde } from '../schema.ts';
import { gardesDe } from './calcul.ts';
import { ACTION_MISE_EN_SERVICE, avisArmementPour, chefsDeLaGarde, ecrituresGardes, urlGarde } from './ecritures.ts';

// « Je peux venir » (décision 0052) : un agent libre propose de venir en renfort sur un morceau de garde non armé, pour tout le morceau.
// Le chef de garde, le chef de centre ou l'adjoint confirme ou décline (le second qui agit lit « Déjà traité par X »). Confirmé, l'agent
// compte dans les présents ; il peut se retirer avant le début.

type Renfort = typeof renfortGarde.$inferSelect;
const nomDe = (ctx: Contexte, id: number) => {
	const a = ctx.agents.find((x) => x.id === id);
	return a ? `${a.prenom} ${a.nom}` : 'Un agent';
};
// « nuit du vendredi 13 novembre, de 18 h à 6 h »
const quand = (tranche: Periode, p: Periode) => `${texteTranche(tranche)}, ${dePlage(p)}`;

async function exigerAgent(base: Base, acteur: Acteur, maintenant: string) {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	if (acteur.type !== 'personne') throw new DonneeInvalide('Réservé aux personnes ayant une fiche');
	if (!(await aLeDroit(base, acteur, 'DEMANDER_REMPLACEMENT', { type: 'centre' }, aujourdhui))) throw new RefusDroit('DEMANDER_REMPLACEMENT', { type: 'centre' });
	return acteur.id;
}

// Avant la mise en service (le premier réveil), ni carte, ni proposition, ni décision. Une ligne, lue par l'index des actions.
const lireEnService = (base: Base) => base.select({ un: sql`1` }).from(journal).where(eq(journal.action, ACTION_MISE_EN_SERVICE)).limit(1);
const exigerEnService = (lignes: unknown[]) => {
	if (lignes.length === 0) throw new DonneeInvalide('L’armement des gardes n’est pas encore en service');
};

// L'état de la tranche, refait avec ces renforts (le contexte lu avant le geste, le renfort changé en mémoire), sous la condition du geste.
function gardesAvec(base: Base, ctx: Contexte, renforts: Contexte['renforts'], p: Periode, maintenant: string, si: SQL) {
	const apres: Contexte = { ...ctx, renforts };
	return ecrituresGardes(base, apres, gardesDe(apres, [p]), maintenant, si);
}

// L'agent propose de venir sur le morceau qui commence à `debut`.
export async function proposerRenfort(base: Base, acteur: Acteur, debut: string, maintenant: string, reglage: Reglage): Promise<void> {
	const moi = await exigerAgent(base, acteur, maintenant);
	const m = maintenant.slice(0, 16);
	const [ctx, enService] = await Promise.all([lireContexte(base, maintenant, reglage), lireEnService(base)]);
	exigerEnService(enService);
	const instant = { debut, fin: new Date(Date.parse(`${debut}:00Z`) + 60_000).toISOString().slice(0, 16) };
	const tranche = gardesDe(ctx, [instant])[0];
	const morceau = tranche?.morceaux.find((x) => x.debut === debut);
	if (!tranche || !morceau || morceau.fin <= m) throw new DonneeInvalide('Garde introuvable ou passée');
	if (morceau.debut <= m) throw new DonneeInvalide('Garde déjà commencée');
	if (morceau.arme) throw new DonneeInvalide('Cette garde est déjà armée');
	// Décliné sur cette garde : pas de nouvelle proposition.
	if (ctx.renforts.some((r) => r.personneId === moi && r.tranche === tranche.debut && r.etat === 'decline')) throw new DonneeInvalide('Votre renfort n’a pas été retenu sur cette garde');
	if (ctx.renforts.some((r) => r.personneId === moi && r.debut === debut)) throw new DonneeInvalide('Vous avez déjà proposé de venir');
	if (!morceau.candidats.includes(moi)) throw new DonneeInvalide('Vous ne pouvez pas venir sur cette garde');
	const ajoute = sql`exists (select 1 from ${renfortGarde} where ${renfortGarde.personneId} = ${moi} and ${renfortGarde.debut} = ${debut} and ${renfortGarde.creeLe} = ${m} and ${renfortGarde.etat} = 'propose')`;
	const donnees = { titre: 'Renfort proposé', texte: `${nomDe(ctx, moi)} peut venir, ${quand(tranche, morceau)}.`, url: urlGarde(tranche.debut) };
	const chefs = chefsDeLaGarde(ctx.chefs, tranche.equipeId).filter((x) => x !== moi);
	const propose = { id: 0, personneId: moi, debut, fin: morceau.fin, tranche: tranche.debut, trancheFin: tranche.fin, equipeId: tranche.equipeId, etat: 'propose' as const, trancheePar: null };
	// Deux propositions à la même seconde : l'index unique refuse la seconde, et tout son batch (pas d'avis en double).
	await base.batch([
		base.insert(renfortGarde).values({ personneId: moi, debut, fin: morceau.fin, tranche: tranche.debut, trancheFin: tranche.fin, equipeId: tranche.equipeId, etat: 'propose', creeLe: m }),
		ligneJournalSi(base, { acteur: `personne:${moi}`, action: 'proposer_renfort', cibleType: 'garde', cibleId: null, details: { debut } }, m, ajoute),
		...avisArmementPour(base, chefs, donnees, m, ajoute),
		mettreEnFile(base, chefs, 'remplacements', { ...donnees, tag: `renfort:${debut}:${moi}` }, m, ajoute, 'armement'),
		// Il n'est plus de ceux qui peuvent venir.
		...gardesAvec(base, ctx, [...ctx.renforts, propose], morceau, m, ajoute)
	] as unknown as Parameters<Base['batch']>[0]).catch((erreur: unknown) => {
		if (/UNIQUE/i.test(String(erreur instanceof Error ? `${erreur.message} ${String(erreur.cause ?? '')}` : erreur))) throw new DonneeInvalide('Vous avez déjà proposé de venir');
		throw erreur;
	});
}

// Lu avec le contexte ; un renfort d'un autre état que `etats` a déjà été traité.
async function lireRenfort(base: Base, id: number, maintenant: string, reglage: Reglage) {
	if (!Number.isInteger(id) || id < 1) throw new DonneeInvalide('Renfort introuvable');
	const [[r], ctx, enService] = await Promise.all([base.select().from(renfortGarde).where(eq(renfortGarde.id, id)), lireContexte(base, maintenant, reglage), lireEnService(base)]);
	if (!r) throw new DonneeInvalide('Renfort introuvable');
	exigerEnService(enService);
	return { r, ctx };
}
const dejaTraite = (ctx: Contexte, r: Pick<Renfort, 'trancheePar'>) => {
	const qui = /^personne:(\d+)$/.exec(r.trancheePar ?? '')?.[1];
	return new DonneeInvalide(qui ? `Déjà traité par ${nomDe(ctx, Number(qui))}` : 'Ce renfort a déjà été traité');
};
const tranche = (r: Renfort): Periode => ({ debut: r.tranche, fin: r.trancheFin });
// Le geste écrit est bien celui-ci.
const geste = (id: number, etat: string, par: number, maintenant: string) =>
	sql`exists (select 1 from ${renfortGarde} where ${renfortGarde.id} = ${id} and ${renfortGarde.etat} = ${etat} and ${renfortGarde.trancheePar} = ${`personne:${par}`} and ${renfortGarde.trancheeLe} = ${maintenant})`;

// Le chef de garde de l'équipe, le chef de centre ou l'adjoint confirme (`oui`) ou décline.
export async function deciderRenfort(base: Base, acteur: Acteur, id: number, oui: boolean, maintenant: string, reglage: Reglage): Promise<void> {
	const moi = await exigerAgent(base, acteur, maintenant);
	const m = maintenant.slice(0, 16);
	const { r, ctx } = await lireRenfort(base, id, maintenant, reglage);
	if (!chefsDeLaGarde(ctx.chefs, r.equipeId ?? 0).includes(moi)) throw new RefusDroit('VALIDER_REMPLACEMENT', r.equipeId === null ? { type: 'centre' } : { type: 'equipe', id: r.equipeId }, 'Réservé au chef de garde, au chef de centre et à l’adjoint');
	if (r.personneId === moi) throw new RefusDroit('VALIDER_REMPLACEMENT', { type: 'centre' }, 'Un autre chef confirme votre renfort');
	if (r.etat !== 'propose') throw dejaTraite(ctx, r);
	if (r.debut <= m) throw new DonneeInvalide('Garde déjà commencée');
	// Confirmé, l'agent doit être encore libre : ni d'astreinte, ni en vacances, ni engagé (demande, autre renfort) sur ces heures.
	if (oui && (!disponible(ctx, r.personneId, [r]) || ctx.renforts.some((x) => x.id !== id && x.personneId === r.personneId && x.etat === 'confirme' && chevauche(x, r)))) throw new DonneeInvalide('L’agent n’est plus libre sur cette garde');
	const etat: 'confirme' | 'decline' = oui ? 'confirme' : 'decline';
	const si = geste(id, etat, moi, m);
	const texte = oui ? `Vous venez en renfort, ${quand(tranche(r), r)}. Merci.` : `Votre renfort n’est pas retenu, ${quand(tranche(r), r)}.`;
	await base.batch([
		base.update(renfortGarde).set({ etat, trancheePar: `personne:${moi}`, trancheeLe: m }).where(and(eq(renfortGarde.id, id), eq(renfortGarde.etat, 'propose'))),
		ligneJournalSi(base, { acteur: `personne:${moi}`, action: oui ? 'confirmer_renfort' : 'decliner_renfort', cibleType: 'garde', cibleId: id }, m, si),
		...avisArmementPour(base, [r.personneId], { titre: oui ? 'Renfort confirmé' : 'Renfort non retenu', texte, url: '/' }, m, si),
		mettreEnFile(base, [r.personneId], 'remplacements', { titre: oui ? 'Renfort confirmé' : 'Renfort non retenu', texte, url: '/', tag: `renfort:${id}` }, m, si, 'armement'),
		...gardesAvec(base, ctx, ctx.renforts.map((x) => (x.id === id ? { ...x, etat } : x)), r, m, si)
	] as unknown as Parameters<Base['batch']>[0]);
	const [apres] = await base.select({ trancheePar: renfortGarde.trancheePar, trancheeLe: renfortGarde.trancheeLe }).from(renfortGarde).where(eq(renfortGarde.id, id));
	if (apres?.trancheePar !== `personne:${moi}` || apres.trancheeLe !== m) throw dejaTraite(ctx, apres ?? { trancheePar: null });
}

// L'agent se retire avant le début : le chef de garde (à défaut le chef de centre et l'adjoint) est prévenu, le calcul repart.
export async function retirerRenfort(base: Base, acteur: Acteur, id: number, maintenant: string, reglage: Reglage): Promise<void> {
	const moi = await exigerAgent(base, acteur, maintenant);
	const m = maintenant.slice(0, 16);
	const { r, ctx } = await lireRenfort(base, id, maintenant, reglage);
	if (r.personneId !== moi) throw new RefusDroit('DEMANDER_REMPLACEMENT', { type: 'centre' }, 'Ce n’est pas votre renfort');
	if (r.etat !== 'propose' && r.etat !== 'confirme') throw new DonneeInvalide('Ce renfort n’est plus en cours');
	if (r.debut <= m) throw new DonneeInvalide('Garde déjà commencée');
	const si = geste(id, 'retire', moi, m);
	const texte = `${nomDe(ctx, moi)} ne vient plus en renfort, ${quand(tranche(r), r)}.`;
	const prevenus = valideurs(ctx.chefs, r.equipeId, moi);
	await base.batch([
		base.update(renfortGarde).set({ etat: 'retire', trancheePar: `personne:${moi}`, trancheeLe: m }).where(and(eq(renfortGarde.id, id), eq(renfortGarde.etat, r.etat))),
		ligneJournalSi(base, { acteur: `personne:${moi}`, action: 'retirer_renfort', cibleType: 'garde', cibleId: id }, m, si),
		...avisArmementPour(base, prevenus, { titre: 'Renfort retiré', texte, url: urlGarde(r.tranche) }, m, si),
		mettreEnFile(base, prevenus, 'remplacements', { titre: 'Renfort retiré', texte, url: urlGarde(r.tranche), tag: `renfort:${id}` }, m, si, 'armement'),
		...gardesAvec(base, ctx, ctx.renforts.filter((x) => x.id !== id), r, m, si)
	] as unknown as Parameters<Base['batch']>[0]);
}

// La garde (tranche d'une équipe d'astreinte) où tombe ce moment, dans les semaines lues.
function trancheDe(ctx: Contexte, moment: string): (Periode & { equipeId: number }) | undefined {
	for (const s of ctx.semaines) {
		const heures = reunir([...s.periodes, ...(s.imposees ?? []).map(({ debut, fin }) => ({ debut, fin }))]);
		const t = tranchesDe(heures, ctx.reglages(Number(s.debut.slice(0, 4)))).find((x) => x.debut <= moment && moment < x.fin);
		if (t) return { ...t, equipeId: equipeAuMoment(s, t.debut) };
	}
	return undefined;
}

// Le renfort polyvalent rejoint une garde de n'importe quelle équipe, sans accord : la garde entière, quelques heures ou un créneau
// à la minute, dans une même garde. Mêmes conditions qu'un renfort ; il compte aussitôt dans les présents, le chef de garde est prévenu.
export async function rejoindreGarde(base: Base, acteur: Acteur, p: { debut: unknown; fin: unknown }, maintenant: string, reglage: Reglage): Promise<void> {
	const moi = await exigerAgent(base, acteur, maintenant);
	if (!(await aLeDroit(base, acteur, 'RENFORT_POLYVALENT', { type: 'centre' }, maintenant.slice(0, 10)))) throw new RefusDroit('RENFORT_POLYVALENT', { type: 'centre' });
	const m = maintenant.slice(0, 16);
	const { debut, fin } = p;
	if (!valide(debut) || !valide(fin)) throw new DonneeInvalide('Indiquez le début et la fin du renfort');
	if (!existeAParis(debut) || !existeAParis(fin)) throw new DonneeInvalide('Cette heure n’existe pas cette nuit-là (passage à l’heure d’été)');
	if (fin <= debut) throw new DonneeInvalide('La fin doit venir après le début');
	if (debut <= m) throw new DonneeInvalide('Choisissez des heures à venir');
	if (instantDeParis(fin) - instantDeParis(debut) < 3_600_000) throw new DonneeInvalide('Un renfort dure au moins 1 h');
	const ctx = await lireContexte(base, maintenant, reglage);
	const tranche = trancheDe(ctx, debut);
	if (!tranche) throw new DonneeInvalide('Aucune garde à ces heures');
	if (fin > tranche.fin) throw new DonneeInvalide(`Le renfort doit finir ${jourEnLettres(tranche.fin)} à ${heure(tranche.fin)} au plus tard`);
	const periode = { debut, fin };
	// Les mêmes conditions qu'un renfort, dites une à une. Les vacances se voient au jour de chaque morceau (comme un créneau).
	if (!peutRemplacer(ctx, moi)) throw new DonneeInvalide('Seul un agent opérationnel vient en renfort');
	if (dAstreinte(ctx, moi, periode)) throw new DonneeInvalide('Vous êtes d’astreinte à ces heures');
	if (morceaux(ctx, [periode]).some((x) => enVacances(ctx.vacances, moi, x))) throw new DonneeInvalide('Vous êtes en vacances ce jour-là');
	if (!sansEngagement(ctx, moi, [periode])) throw new DonneeInvalide('Vous êtes déjà engagé à ces heures');
	if (ctx.renforts.some((r) => r.personneId === moi && (r.etat === 'propose' || r.etat === 'confirme') && chevauche(r, periode))) throw new DonneeInvalide('Vous venez déjà en renfort à ces heures');
	const par = `personne:${moi}`;
	const ajoute = sql`exists (select 1 from ${renfortGarde} where ${renfortGarde.personneId} = ${moi} and ${renfortGarde.debut} = ${debut} and ${renfortGarde.creeLe} = ${m} and ${renfortGarde.etat} = 'confirme' and ${renfortGarde.trancheePar} = ${par})`;
	const prevenus = valideurs(ctx.chefs, tranche.equipeId, moi);
	const donnees = { titre: 'Renfort annoncé', texte: `${nomDe(ctx, moi)} vient en renfort, ${quand(tranche, periode)}.`, url: urlGarde(tranche.debut) };
	const ligne = { personneId: moi, debut, fin, tranche: tranche.debut, trancheFin: tranche.fin, equipeId: tranche.equipeId, etat: 'confirme' as const, trancheePar: par };
	await base.batch([
		base.insert(renfortGarde).values({ ...ligne, creeLe: m, trancheeLe: m }),
		ligneJournalSi(base, { acteur: par, action: 'rejoindre_garde', cibleType: 'garde', cibleId: null, details: { debut, fin } }, m, ajoute),
		...avisArmementPour(base, prevenus, donnees, m, ajoute),
		mettreEnFile(base, prevenus, 'remplacements', { ...donnees, tag: `renfort:${debut}:${moi}` }, m, ajoute, 'armement'),
		// Seules les gardes touchées sont refaites.
		...gardesAvec(base, ctx, [...ctx.renforts, { id: 0, ...ligne }], periode, m, ajoute)
	] as unknown as Parameters<Base['batch']>[0]).catch((erreur: unknown) => {
		if (/UNIQUE/i.test(String(erreur instanceof Error ? `${erreur.message} ${String(erreur.cause ?? '')}` : erreur))) throw new DonneeInvalide('Vous venez déjà en renfort à ces heures');
		throw erreur;
	});
}
