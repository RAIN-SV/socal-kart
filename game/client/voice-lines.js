// 11/10 c: commentator voice lines (shared by the game and scripts/gen-voice.mjs — no browser APIs here)
/** 11/10 c: what the commentator SAYS out loud (a passionate female race caller) — no names, so every line can be a
 *  pre-recorded clip (scripts/gen-voice.mjs) and still fits; the caption on screen keeps the names.
 *  11/11: rewritten short and punchy, the way a real race caller talks (2-5 words, one beat per line). */
export const VOICE = {
  start: ["Lights out — GO!", "And they're OFF!", "Green light — floor it!"],
  lead: ["New leader!", "Into the lead!", "Change at the top!"],
  overtake: ["What a move!", "Clean pass!", "Up a place!"],
  drop: ["Lost a spot — chase 'em down!", "Don't let 'em go!"],
  hit: ["Direct hit!", "Bullseye!"],
  hit_you: ["Ouch! Shake it off!", "Hit! Get back in it!"],
  final: ["Final lap!", "Last lap — all or nothing!"],
  dive: ["Into the whale!", "Diving in!"],
  air: ["Big air!", "Airborne!"],
  rail: ["On the wires!", "Grind it!"],
  purple: ["Purple sparks — boost!", "Perfect drift!"],
  win: ["Checkered flag!", "And that's the win!"],
  win_you: ["You WIN!", "Champion!"],
  close: ["Photo finish!", "By a nose!"],
  rival: ["Rival spotted — payback time!"], revenge: ["Sweet revenge!"], item: ["Item away!"], wish: ["Your track — let's race!"],
};
