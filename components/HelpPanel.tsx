export default function HelpPanel() {
  return (
    <section className="stack">
      <div className="card prose">
        <h2>How to use NyAiSaathi</h2>
        <p>
          This tool is for legal aid lawyers, paralegal volunteers, jail staff and family members who help a person in
          custody understand their papers.
        </p>
        <ol>
          <li>
            <strong>Choose the language</strong> the person speaks best.
          </li>
          <li>
            <strong>Take a photo</strong> of each page of the bail order, bail bond, charge sheet or any court paper.
            Use good light, hold the phone straight, and keep the whole page in the photo. Or upload a PDF.
          </li>
          <li>
            <strong>Press “Explain”.</strong> In about a minute you get a simple explanation: is bail granted, how much
            money and how many sureties are needed, what conditions to follow, the next court date, and what to do
            next.
          </li>
          <li>
            <strong>Press “Play” under “Hear the explanation”</strong> for a spoken explanation made for listening —
            for anyone who cannot read. Every section also has its own Listen button. Turn on <em>Show English</em> to
            check the translation against the original.
          </li>
          <li>
            Check <strong>“Missing or unclear in this paper”</strong> (for example a missing hearing date, bond amount
            or page) and use <strong>“Questions to ask your lawyer”</strong>. “Copy for lawyer” copies them in English.
          </li>
          <li>
            If the photo was misread, open <strong>“Text read from the document”</strong>, correct it, and press{" "}
            <em>Explain again with this text</em>.
          </li>
          <li>
            <strong>Ask questions</strong> by typing or with the microphone. Answers are read aloud.
          </li>
          <li>
            <strong>Print</strong> the explanation to leave a copy with the person or their family.
          </li>
        </ol>
        <h3>Important</h3>
        <ul>
          <li>This tool explains — it does not replace a lawyer. AI can make mistakes; always check amounts, dates and conditions against the original paper.</li>
          <li>Every person in custody has the right to a free lawyer. Contact the District Legal Services Authority (DLSA) or call 15100.</li>
          <li>Papers are sent to the AI service only to make the explanation. This app does not save them.</li>
        </ul>
      </div>
    </section>
  );
}
