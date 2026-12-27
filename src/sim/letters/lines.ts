// Six Sundays on the road, written from inside. The words Kai wrote
// are on the cards themselves. Only the other end of the call is heard.
const LOU = 'Mama Lou (phone)';
const TESS = 'Tess';
const NELL = 'Nell';
const VIC = 'Vic';

export type MailLine = readonly [speaker: string, text: string];
export const MAIL_LINES = {
  wheels: [
    [LOU, 'Seventh Hand Books called. They found a postcard for me. They say you signed it.'],
    [LOU, 'East Elm, baby. Have a look in that stack on the end.'],
  ],
  books: [
    [LOU, 'Send me a picture. Oh, that little blue truck. You used to draw it on my gas bills.'],
    [LOU, 'Six years I’ve been mad at you over this. Where did they get it?'],
    [LOU, 'What’s that sticker? Gas and Grits? That’s Tess, out in Dry Creek.'],
  ],
  garage: [
    [TESS, 'Found that book under the seat of a county van. Gave it to the shop on Elm.'],
    [TESS, 'Deputy came back asking. Looked like he wanted to cry.'],
    [TESS, 'Paid me to leave anything else in the mailbox at Hollister Bottoms. So I did.'],
    [TESS, 'He’ll stop at the diner first. They always do.'],
  ],
  receipt: [
    [LOU, 'Look at the work order. County van, new alternator.'],
    [LOU, 'Anything left in the cab goes in the mailbox at Hollister Bottoms.'],
  ],
  field: [
    [LOU, 'Is that a police radio? Get in the corn, baby. Listen.'],
  ],
  ditch: [
    ['Deputy', 'Mailbox is empty. And, uh, the van’s in the lake.'],
    ['Deputy', 'Lake Collines. I braked. It didn’t. Three bags floated off, the red ones.'],
    ['Deputy', 'I’m not going in after them. You said that mail was for the shredder.'],
  ],
  ramp: [
    ['Tess (phone)', 'Got a tow call from the lake. Same van.'],
    ['Tess (phone)', 'There are two boats at the dock. Get those bags. I can drive real slow.'],
  ],
  rescued: [
    [LOU, 'Paper still dry? Well, thank God for government spending.'],
    [LOU, 'You drew the windmills. We used to count them from Opal Lookout.'],
    [LOU, 'Then the truck would boil over and we’d go home. Never did get up that mountain.'],
    [LOU, 'Something’s off in that picture. Check it in the telescope up there.'],
  ],
  clock: [
    [LOU, 'That’s no windmill. That’s a stamp.'],
    [LOU, 'See the hands? That’s the clock over Southbank Market. Ask for Nell.'],
  ],
  counter: [
    [NELL, 'Red bags? Those went missing years ago. Half the market’s still waiting on them.'],
    [NELL, 'Prison mail came through here. That scribble’s Vic, my old boss. I’ll find his number.'],
    [NELL, 'I’ll do the stalls. Take these three round the corner for me?'],
    [NELL, 'Scooter’s yours. Be quick and you can have my tip money.'],
  ],
  route: [
    ['Nell (phone)', 'The lady at Grove House rang. Couldn’t get a word out.'],
    ['Nell (phone)', 'Vic runs the tram up Mount Kestrel now. He got real quiet when I said your name.'],
    ['Nell (phone)', 'He says the bronze bird, up top. Wear a coat.'],
  ],
  trail: [
    ['Mira (phone)', 'Dad’s on his break. Red posts behind the lodge, all the way to the bird.'],
    ['Mira (phone)', 'He took two cocoas. They’ll be stone cold and he won’t come down.'],
  ],
  bird: [
    [VIC, 'Kai Navarro. I’d know that truck anywhere. You, I never met.'],
    [VIC, 'The county had me read your mail. Any name you let slip, I called it in.'],
    [VIC, 'You never gave me one. Just you and her in that truck. Every Sunday, a bit further west.'],
    [VIC, 'So one Sunday, my girl and I followed your directions.'],
    [VIC, 'She was sixteen. She runs the other tram now.'],
    [VIC, 'They told me to burn the lot. I filed it, and thought that made me a good man.'],
    [VIC, 'All those years. All I had to do was buy a stamp.'],
    [VIC, 'This one I kept. I can take it down to her, if you want.'],
  ],
  sent: [
    [VIC, 'I’ll put it in her hand. You have my word.'],
  ],
  delivered: [
    [LOU, 'Baby, there’s a man at my door in a tram jacket. Says he owes me a stamp.'],
    [LOU, 'You asked if the truck still starts. Every Sunday, baby.'],
    [LOU, 'I was answering you and I didn’t know it.'],
    [LOU, 'Next Sunday, you drive.'],
  ],
  kept: [
    [VIC, 'Under the bird, then. You two can come and get it yourselves.'],
  ],
  sunday: [
    [LOU, 'I told you that truck sat under a sheet for six years. I lied.'],
    [LOU, 'Sundays I drove her to the foot of that mountain. Couldn’t do the last bit without you.'],
    [LOU, 'Next Sunday, you drive.'],
  ],
} as const satisfies Record<string, readonly MailLine[]>;
export type MailScene = keyof typeof MAIL_LINES;
