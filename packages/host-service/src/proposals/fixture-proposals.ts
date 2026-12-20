import type { z } from "zod";
import type { proposalSchema } from "./proposal-schema";

export const FIXTURE_ACCOUNT = "fixture";

/** Invented proposals; no customer, account or ticket is behind them. */
export const FIXTURE_PROPOSALS: z.input<typeof proposalSchema>[] = [
	{
		accountId: FIXTURE_ACCOUNT,
		proposalId: "loan-bike-returns",
		revision: 1,
		generation: 1,
		taskId: "fixture-task-1",
		reportId: "fixture-report",
		reportVersion: 1,
		title: "Leenfiets vanzelf terug in de planning",
		problem:
			"Een leenfiets die terugkomt, staat nog als uitgeleend in de planning. De monteur zoekt hem nu zelf op en zet hem met de hand terug.",
		recommendation:
			"Zet een leenfiets terug in de planning zodra de reparatie is opgehaald. Het fietsnummer en de borg blijven gelijk.",
		expectedEffect:
			"Eén handeling minder per opgehaalde fiets. Toets dit in één filiaal.",
		effort:
			"Middel. De planning, het ophaalscherm en de controle op de borg veranderen.",
		whyNow: "Kwam in vier weken in drie filialen voor.",
		evidence: [
			{ kind: "internal", label: "Werkwijze: leenfietsen", visible: true },
			{ kind: "internal", visible: false },
			{ kind: "research", label: "Onderzoek van deze week", visible: true },
		],
		question: {
			text: "Mag een leenfiets zonder controle terug in de planning als er geen schade is gemeld?",
			options: [
				{
					label: "Ja, als er geen schade is gemeld",
					meaning:
						"De fiets is meteen weer vrij. Bij een schademelding kijkt eerst een monteur.",
				},
				{
					label: "Nee, altijd eerst een monteur",
					meaning:
						"Iemand geeft elke fiets vrij. Minder kans op een kapotte leenfiets, wel een stap extra.",
				},
			],
			recommended: "Ja, als er geen schade is gemeld",
		},
		technicalChoices: [
			"De fiets houdt zijn nummer en geschiedenis.",
			"Wie de planning nu niet mag zien, ziet haar straks ook niet.",
		],
	},
	{
		accountId: FIXTURE_ACCOUNT,
		proposalId: "uncollected-repair-reminder",
		revision: 1,
		generation: 1,
		taskId: "fixture-task-2",
		reportId: "fixture-report",
		reportVersion: 1,
		title: "Seintje als een reparatie blijft staan",
		problem:
			"Een fiets die klaar is, blijft soms weken staan. Wie er achteraan moet, weet de balie nu uit het hoofd.",
		recommendation:
			"Zet na vijf werkdagen een taak klaar bij de balie, met de reparatiebon erbij. Er gaat niets vanzelf naar de eigenaar.",
		expectedEffect: "Minder fietsen die in de weg staan.",
		effort: "Klein. Eén regel bij reparaties en een bestaande taak.",
		whyNow: "In de proefmaand bleven 6 van de 20 fietsen te lang staan.",
		evidence: [
			{ kind: "research", label: "Onderzoek van deze week", visible: true },
		],
	},
	{
		accountId: FIXTURE_ACCOUNT,
		proposalId: "stock-count-on-phone",
		revision: 2,
		generation: 1,
		taskId: "fixture-task-3",
		reportId: "fixture-report",
		reportVersion: 2,
		title: "Voorraad tellen op je telefoon",
		problem:
			"Wie in het magazijn telt, schrijft het op papier en typt het later over. Dat gebeurt soms pas na dagen.",
		recommendation:
			"Maak een klein scherm waarmee je op je telefoon een streepjescode scant en het aantal invult.",
		expectedEffect: "De voorraad klopt dezelfde dag.",
		effort:
			"Middel. Een nieuw klein scherm; de regels voor voorraad blijven gelijk.",
		whyNow:
			"Het nieuwe voorraadscherm is af, dus de reden om te wachten is voorbij.",
		changes:
			"Het voorstel is kleiner geworden: alleen scannen en een aantal invullen.",
		previousDecisions: [
			{
				revision: 1,
				decision: "later",
				decidedBy: "Testgebruiker",
				decidedAt: "2026-11-23T09:00:00Z",
				note: "Eerst het nieuwe voorraadscherm af",
			},
		],
		evidence: [
			{
				kind: "internal",
				label: "Eerder besluit over voorraad",
				visible: true,
			},
		],
	},
];
