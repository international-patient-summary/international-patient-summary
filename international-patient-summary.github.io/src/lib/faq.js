// The questions the About page answers. The page shows them and schema.js marks them up,
// both from here, so the markup never says what a visitor cannot read. They are not on
// the home page, which sends most visitors on to their own language. Each answer
// restates the English introduction (locales/en-001): change the two together.
export const FAQ = [
	{
		question: 'What is the International Patient Summary?',
		answer:
			'The International Patient Summary (IPS) is a worldwide standard for a short electronic health record extract. It holds the basic clinical facts a clinician needs to treat a patient safely, wherever the patient is.'
	},
	{
		question: 'What does an IPS contain?',
		answer:
			'Three sections are required: Medication Summary, Allergies and Intolerances, and Problem List. Four are recommended: Immunizations, History of Procedures, Medical Devices, and Diagnostic Results. Others, such as Vital Signs and Advance Directives, are optional.'
	},
	{
		question: 'Is an IPS a full medical record?',
		answer:
			'No. An IPS is deliberately minimal, and it is only as complete and current as its source and its author. Confirm critical facts with the patient when possible.'
	},
	{
		question: 'When is an IPS used?',
		answer:
			'It was designed for emergency and unplanned care, especially away from home or across a border. It also serves planned care, such as referrals, admissions, and discharges.'
	},
	{
		question: 'Can patients hold their own IPS?',
		answer:
			'Yes. Patients can hold, view, and share their own summary from a phone app, a portal, or a printed copy.'
	},
	{
		question: 'Which standards define the IPS?',
		answer:
			'ISO 27269 and EN 17269 define what a patient summary contains. The HL7 FHIR and HL7 CDA implementation guides define how to encode it.'
	}
];
