export type RightsCard = { id: string; title: string; body: string };

/**
 * Source content in plain English. Translations are generated on demand.
 * Have a lawyer review this text before wide deployment.
 */
export const RIGHTS_EN: RightsCard[] = [
  {
    id: "legal-aid",
    title: "You have the right to a free lawyer",
    body:
      "Every person in jail or police custody can get a lawyer for free, whatever their income. This is a right under Article 39A of the Constitution and Section 12 of the Legal Services Authorities Act, 1987. Ask the jail superintendent or the legal aid clinic in the jail, or ask your family to contact the District Legal Services Authority (DLSA) at the district court. You can also call the free NALSA helpline: 15100.",
  },
  {
    id: "grounds",
    title: "You must be told why you were arrested",
    body:
      "The police must tell you the reason for your arrest (Article 22(1) of the Constitution, Section 47 of the BNSS). If the offence is bailable, they must also tell you that you can be released on bail. You can ask the police to inform a family member or friend about your arrest.",
  },
  {
    id: "24-hours",
    title: "You must be taken to a magistrate within 24 hours",
    body:
      "After arrest, the police must bring you before a magistrate within 24 hours, not counting travel time (Article 22(2) of the Constitution, Section 58 of the BNSS). The police cannot keep you longer without the magistrate's order. Tell the magistrate if you were beaten or mistreated.",
  },
  {
    id: "bailable",
    title: "For a bailable offence, bail is your right",
    body:
      "If every offence you are charged with is bailable, the police or court must release you on bail when you are ready to give it (Section 478 of the BNSS, earlier Section 436 of the CrPC). If you cannot arrange bail within one week of arrest, the court can treat you as a poor person and release you on your own bond without sureties.",
  },
  {
    id: "default-bail",
    title: "Default bail: if the charge sheet is late",
    body:
      "The police must finish the investigation and file the charge sheet within 60 days, or 90 days for offences punishable with death, life imprisonment, or 10 years or more (Section 187(3) of the BNSS, earlier Section 167(2) of the CrPC). If they do not, you have a right to be released on bail. You or your lawyer must apply for it before the charge sheet is filed. Some special laws, such as the NDPS Act and UAPA, allow longer periods.",
  },
  {
    id: "undertrial-limit",
    title: "If you have been in jail for a long time without trial",
    body:
      "If you have spent half of the maximum punishment for your offence in jail while waiting for trial, the court should release you on bond (Section 479 of the BNSS, earlier Section 436A of the CrPC). If this is your first offence, this applies after one-third of the maximum punishment. This does not apply to offences punishable with death or life imprisonment. The jail superintendent must apply to the court for you. Ask your legal aid lawyer to check.",
  },
  {
    id: "bail-not-released",
    title: "Bail granted but still in jail?",
    body:
      "Many people stay in jail because they cannot arrange the surety or the money. The Supreme Court has said that if a person is not released within 7 days of getting bail, the jail must inform the District Legal Services Authority, who will send a lawyer or paralegal to help. Your lawyer can ask the court to reduce the bond amount, accept fewer sureties, or release you on a personal bond.",
  },
  {
    id: "bond-surety",
    title: "What are a personal bond and a surety?",
    body:
      "A personal bond is your written promise to come to court on every date. If you break it, you may have to pay the amount written in it. A surety is another person, such as a relative or neighbour, who promises the court that you will come. If you do not come, the surety may have to pay the amount. A surety usually needs to show an ID proof and proof of address or property. The court decides how much and how many sureties are needed.",
  },
  {
    id: "conditions",
    title: "Follow your bail conditions",
    body:
      "After release, go to court on every date given to you. Follow every condition in the bail order, such as reporting to the police station, not leaving the area, or not contacting witnesses. If you break a condition or miss a date, your bail can be cancelled and you can be arrested again. If you cannot attend a date because of illness or an emergency, tell your lawyer immediately.",
  },
  {
    id: "silence",
    title: "You cannot be forced to speak against yourself",
    body:
      "No one can force you to be a witness against yourself (Article 20(3) of the Constitution). A confession made to the police cannot be used as evidence against you in court (Section 23 of the BSA, earlier Section 25 of the Evidence Act). Torture and beating in custody are illegal.",
  },
  {
    id: "in-prison",
    title: "Your rights inside prison",
    body:
      "You have the right to meet your lawyer, to meet family as per jail rules, to medical treatment, to clean food and water, and to be treated with dignity. You can write to the court, the District Legal Services Authority, or the jail visitors if your rights are being violated. Undertrial prisoners should be kept separate from convicted prisoners.",
  },
];
