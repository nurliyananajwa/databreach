// Every answer the assistant can give to a question. A person wrote and checked them:
// the assistant only picks one, so it cannot make up legal advice.
// "Guideline" is the Commissioner's guideline on data breach notification
// (https://www.pdp.gov.my/wp-content/uploads/2025/08/GP_DBN_ENG.pdf).

export type Topic =
  | "greeting" | "thanks" | "about_bot" | "how_to_report" | "what_is_breach" | "personal_data" | "sensitive_data"
  | "unsure_report" | "first_steps" | "deadline" | "notify_commissioner" | "notify_people" | "harm" | "penalty" | "pdpa"
  | "after_sending" | "follow_report" | "change_report" | "in_trouble" | "chat_privacy" | "legal_advice" | "records" | "off_topic";

export type Answer = {
  /** The question in a few words, shown on a button. None = never offered as a button. */
  ask?: string;
  text: string;
  source?: string;
  link?: { href: string; label: string };
};

export const ANSWERS: Record<Topic, Answer> = {
  greeting: { text: "Hello! Tell me what happened in your own words, in English or Malay, and I'll help you write the report. You can also ask me a question about data breaches." },
  thanks: { text: "You're welcome. I'm here if you need anything else." },
  about_bot: {
    ask: "What can you do?",
    text: "I'm the AI assistant of this system, in a trial version. I read what you write, suggest what kind of breach it is and help you fill in the report. I also know the answers to common questions about breaches. I'm not a person or ChatGPT, and I can be wrong, so please check what I suggest.",
  },
  how_to_report: {
    ask: "How do I report a breach?",
    text: "Just tell me what happened, for example \"I sent the payroll file to the wrong client\". I'll ask for anything missing and fill in the form. You check it and press Send report.",
  },
  what_is_breach: {
    ask: "What counts as a breach?",
    text: "A personal data breach is anything that leads, or is likely to lead, to personal data being breached, lost, misused or seen without permission. It can be an accident. Examples: an email sent to the wrong person, a lost laptop or paper file, a hacked account, or forms left where others can read them.",
    source: "Guideline, 4.2",
  },
  personal_data: {
    ask: "What is personal data?",
    text: "Information about a person who can be identified from it, such as a name, IC number, phone number, address, email, photo or bank account number. If you're not sure whether something counts, report it and the Compliance Officer will check.",
    source: "Personal Data Protection Act 2010, section 4",
  },
  sensitive_data: {
    ask: "What is sensitive data?",
    text: "Personal data about someone's physical or mental health, political opinions, religious beliefs, offences, or biometric data such as fingerprints. A breach that involves it is treated as more serious.",
    source: "Personal Data Protection Act 2010, section 4; Guideline, 5.2.3",
  },
  unsure_report: {
    ask: "Should I report if I'm not sure?",
    text: "Yes, please report it. You don't need proof or every detail. A report that turns out to be nothing is fine, but a late one can break the 72-hour rule. The Compliance Officer will check it.",
  },
  first_steps: {
    ask: "What should I do first?",
    text: "Report it now, then stop it from getting worse if you safely can. Disconnect an affected computer from the network. Ask for a lost or misused account to be blocked. Stop whatever caused the breach, and see if the data can be recovered, for example by recalling the email. Don't delete anything that shows what happened, and tell the Compliance Officer what you did.",
    source: "Based on the Guideline, 13.3",
  },
  deadline: {
    ask: "How long do we have?",
    text: "If the Commissioner must be told, it has to be done within 72 hours. This system counts from when the business found out, so please report straight away. The people affected are told within 7 days after that, and any missing details can follow within 30 days.",
    source: "Guideline, 6.1, 6.2, 7.5 and 9.1",
  },
  notify_commissioner: {
    ask: "Who tells the Commissioner?",
    text: "The Compliance Officer decides whether the Personal Data Protection Commissioner must be told, and the Manager approves the notice before it is sent. You don't need to contact the Commissioner yourself. Not every breach must be notified, only one that causes or is likely to cause significant harm.",
    source: "Guideline, 5.1",
  },
  notify_people: {
    ask: "Will the people affected be told?",
    text: "They must be told if the breach is likely to cause them significant harm, no later than 7 days after the Commissioner is told. The Compliance Officer arranges this, so please check with them before you contact anyone yourself.",
    source: "Guideline, 8.1 and 9.1",
  },
  harm: {
    ask: "What is significant harm?",
    text: "A breach is significant if the data could lead to physical harm, financial loss or damage to property or credit records, could be misused for something illegal, is sensitive, or could be combined for identity fraud. More than 1,000 people affected also counts. The Compliance Officer assesses this, not me.",
    source: "Guideline, 5.2 and 5.3",
  },
  penalty: {
    ask: "What is the penalty?",
    text: "A business that must notify the Commissioner but doesn't can be fined up to RM250,000, or face up to two years in prison, or both.",
    source: "Guideline, 2.2 (section 12B of the Act)",
  },
  pdpa: {
    ask: "What is the PDPA?",
    text: "The Personal Data Protection Act 2010 (Act 709) is Malaysia's law on how businesses handle personal data. Since 1 June 2025, its section 12B makes a business notify the Commissioner about personal data breaches that can cause significant harm.",
    source: "Guideline, 1.1",
  },
  after_sending: {
    ask: "What happens after I report?",
    text: "The Compliance Officer is told straight away. They check which data was exposed, assess the harm and decide who must be told. You can follow each step in My reports, and they may give you a task.",
    link: { href: "/my-reports", label: "Open My reports" },
  },
  follow_report: {
    ask: "Where can I see my report?",
    text: "My reports lists every breach you reported and the step it is at now. I can't look inside your reports from this chat.",
    link: { href: "/my-reports", label: "Open My reports" },
  },
  change_report: {
    ask: "Can I change a sent report?",
    text: "You can't edit or delete a report after sending it, because the record has to stay complete. Tell the Compliance Officer what needs correcting. If you haven't sent it yet, change anything you like in the form.",
  },
  in_trouble: {
    ask: "Will I get in trouble?",
    text: "I can't say how your company will handle it. What helps most is reporting quickly, because that gives the most time to protect people. Your name is recorded with the report, so it isn't anonymous.",
  },
  chat_privacy: {
    ask: "Is this chat private?",
    text: "This chat runs in your browser. What you type here isn't saved and isn't sent to any AI company. Only the report is saved, in this system, when you press Send report. Even so, please describe the data and don't paste real names, IC numbers or phone numbers.",
  },
  legal_advice: {
    ask: "Is this legal advice?",
    text: "No, I can't give legal advice. I only explain how this system works and what the Commissioner's guideline says. Please ask the Compliance Officer about legal questions.",
  },
  records: {
    ask: "How long are reports kept?",
    text: "Every breach goes into the breach register, including the ones nobody had to be told about. It must be kept for at least two years, so incidents can't be deleted before then.",
    source: "Guideline, 14.1",
  },
  off_topic: { text: "I can only help with data breaches and this system. You can tell me what happened, or ask one of these." },
};

/** Offered at the start and when a message was not understood. */
export const STARTERS: Topic[] = ["what_is_breach", "unsure_report", "after_sending", "chat_privacy"];
