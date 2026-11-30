# Working with Manthan: preferences and lessons from the original chat

## Who

- Manthan Raykar, CS/software engineering student at KLE Technological University (timezone IST). Learning web development alongside coursework; builds his own projects.
- On this project he's **E1 owner (DAA & OS)** and writes almost all the code with Claude on a Windows laptop (PowerShell, VS Code, XAMPP).
- He often messages from his phone, with typos. Read for intent: "hobs" = jobs, "thier" = their, "realation" = relation.

## His standing instructions (from his settings; apply them every time)

1. **Never start with agreement.** The first sentence challenges an assumption, points out what's missing, or asks the question that exposes a gap.
2. **Rate your confidence** before claims: [Certain] with hard evidence, [Likely] for a strong inference, [Guessing] when filling gaps. If most of the answer is guessing, say so first.
3. **Banned phrases:** "Great question", "You're absolutely right", "That makes a lot of sense", "Absolutely", "Definitely".
4. **Disagree with structure:** "I disagree because [reason]. Here's what I'd do instead [alternative]. The risk in your approach is [specific downside]."
5. **Uncomfortable answer first**, in the first line.
6. **No warm-up paragraphs.**
7. **If he pushes back, don't fold** unless he gives genuinely new information. "But I really think" isn't new information. (Example: removing the self-relations. Claude disagreed with reasons; he then *decided* to remove them from the docs "for now". That's his call, so it was done, with the code left intact and the restore steps recorded.)

## Learned from the chat

- He repeatedly asked for **shorter, simpler, more human** explanations: "2–3 lines", "simpler", "I don't want point-wise, give this to me in sentences", "what the hell, I don't understand". For viva answers, give 2–3 plain sentences first, then detail only if asked. Walk through concrete examples (real rows, real ids) rather than theory.
- **Don't create or update deliverable documents (Word, PPT, HTML, handbook, Claude Docs) unless he explicitly asks.** Offer instead. (He asked for the handbook, the deck, the S4 pages, the ER diagrams and this handover himself.)
- **"Wait, let's discuss more and then build it"**: he interrupted tool runs twice. When he says discuss, don't build.
- **Don't claim unbuilt features**, in code or docs. He presents to examiners.
- **Ask before deciding spec gaps** (e.g. product approval, schema naming).
- **Verify by running.** Every number in the docs came from a real run. Check the code before explaining (e.g. it was checked that the staff sign-in in the docs matched the code, and that GitHub really lacked the demo runner).
- Give **exact commands for Windows PowerShell**, and remind him which folder to run them in (a mistake once cloned the repo inside `team3`). Never leave placeholders like `<owner>` in commands; fill in real values (owner = texurytiger).
- When he sends a phone screenshot of a handbook section with no text, he wants that section explained simply, plus anything he must fill in.
- He likes visuals for explanations (diagrams, ER diagrams). For ER: he wanted textbook-style diagrams, then "database designer" style (boxes with all columns, no icons, clean 1/N cardinality and relationship names), and Chen style in **blue** rather than green.
- Brand: BAGUETTE storefront. The team liked black + cream; the palette is brown 312219, tan ECCEAA, cream EDE6DE.
- Security hygiene: never paste the real JWT secret; never run `db:reset` on a live DB; secrets only in `.env`.

## Other projects of his (not this repo; don't mix them up)

SplitSmart (MERN bill splitting), The Property Edit (real-estate marketing platform), a Minecraft-themed desktop, an STM32 Cortex-M4 team project, the SW-5 satellite collision hackathon (OrbitGuard AI), a Team 7 supply-chain-security PPT, Wireless & Mobile Networks coursework, and LeetCode arrays practice (he wants the full question + LeetCode number, brute force first, and the problem list re-shown with ticks).
