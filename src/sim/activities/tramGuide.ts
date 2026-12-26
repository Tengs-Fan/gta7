// Small details heard from the cabin. The two cars meet above Switchback Road at the half minute.
export const OPERATOR = 'Mira';
export const TRAM_LINES = [
  [
    { at: 3.5, text: "Welcome aboard. That's the last time your feet touch the ground till Kestrel Lodge." },
    { at: 19, text: 'See that orange bridge? They brought the first tram car across it on a flatbed.' },
    { at: 27.2, text: "Give the other car a wave. It's my dad on the controls." },
    { at: 53, text: 'For the summit trail, go round the back of the lodge. Follow the red posts.' },
  ],
  [
    { at: 3.5, text: 'Last one down buys the hot chocolate. I always lose.' },
    { at: 19, text: "That road does three hairpins. We don't do any." },
    { at: 28, text: "Here comes the uphill car. He's got the better view today." },
    { at: 53, text: "If you think you're faster, there's a start line by the bridge. Bring wheels." },
  ],
] as const;
