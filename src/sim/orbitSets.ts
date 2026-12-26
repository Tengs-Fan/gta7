// The three comics on the posters at Club Orbit. The pause after the question is
// real time to put a hand up. A comic has a different comeback for a quiet room.
export const ORBIT_SETS = [
  {
    name: 'Lenny Quill', title: 'Road Work', woman: false,
    opener: [
      "I drive a cab. Guy gets in at the bottom of Coyote Pass. He's shaking.",
      "He says, it's my first time on this road. Please be careful.",
      "I said, mine too. Come sit up front. We can read the signs together.",
    ],
    question: 'Any other drivers here tonight? Show of hands.',
    yes: [
      'Oh, I remember you! That little orange light on the side of your car?',
      'You can make it do that on purpose. There’s a stick.',
    ],
    quiet: [
      'Nobody? Great. I’m parked across three driveways.',
    ],
    closer: [
      'My agent promised me forty bucks a minute if I ever worked this room.',
      'I’ve got him in the cab outside with the meter running.',
    ],
  },
  {
    name: 'Mae Bell', title: 'Low Tide', woman: true,
    opener: [
      'I ran the chip stand at Cedar Pier. There’s a gull down there who knows the word chips.',
      'So I started spelling it out.',
      'He came back with the vinegar.',
    ],
    question: 'Hands up if you’ve ever fed a gull. Be honest.',
    yes: [
      'Thank you. He left you a review.',
      'One star. Small portions. Had to fly to the table.',
    ],
    quiet: [
      'Of course you haven’t. You just stood there with your lunch in the air taking a picture of it.',
    ],
    closer: [
      'I finally sold him the stand. He’s doing really well.',
      'He cut out the middleman. Now he just takes your wallet.',
    ],
  },
  {
    name: 'Rafi Cruz', title: 'Last Call', woman: false,
    opener: [
      'There’s one working payphone left on Hollister Lane.',
      'I know, because I walked past it yesterday and my mother called.',
      'She goes, your mobile’s off. I’m working my way down the street.',
    ],
    question: 'Show of hands. Who still answers a number they don’t know?',
    yes: [
      'Keep that hand up. Do you own a van?',
      'Actually, never mind. You’re helping my mother move a sofa on Sunday.',
    ],
    quiet: [
      'Smart crowd. I answered once and now I’m moving a sofa on Sunday.',
    ],
    closer: [
      'I asked her how she knew where to find me.',
      'She said, I didn’t. Your brother’s been answering the other end of town all morning.',
    ],
  },
] as const;

export function linesOf(set: typeof ORBIT_SETS[number]): string[] {
  return [...set.opener, set.question, ...set.yes, ...set.quiet, ...set.closer];
}
