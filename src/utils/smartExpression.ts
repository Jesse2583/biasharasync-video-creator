import { CharacterId, LineEmotion, PoseVariant, SpeakerRole } from '../types';

export interface SmartExpressionResult {
  emotion: LineEmotion;
  actingCue: string;
  label: string;
}

const EMOTION_LABELS: Record<LineEmotion, string> = {
  happy: 'Happy',
  angry: 'Angry',
  scared: 'Scared / Begging',
  sad: 'Sad',
  laughing: 'Laughing',
  shocked: 'Shocked',
};

const EMOTION_PATTERNS: Record<
  LineEmotion,
  Array<{ term: string; weight: number }>
> = {
  happy: [
    { term: 'good morning', weight: 6 },
    { term: 'how are you', weight: 6 },
    { term: 'love you', weight: 6 },
    { term: 'thank you', weight: 6 },
    { term: 'well done', weight: 6 },
    { term: 'hallo', weight: 5 },
    { term: 'hello', weight: 5 },
    { term: 'good afternoon', weight: 5 },
    { term: 'good evening', weight: 5 },
    { term: 'welcome', weight: 4 },
    { term: 'proud of you', weight: 5 },
    { term: 'happy', weight: 4 },
    { term: 'smile', weight: 4 },
    { term: 'habari', weight: 5 },
    { term: 'mambo', weight: 4 },
    { term: 'karibu', weight: 4 },
    { term: 'asante', weight: 5 },
    { term: 'bless', weight: 3 },
    { term: 'amazing', weight: 3 },
    { term: 'great job', weight: 4 },
    { term: 'good job', weight: 4 },
    { term: 'nice', weight: 2 },
    { term: 'hey ', weight: 2 },
  ],
  angry: [
    { term: 'where is my money', weight: 7 },
    { term: 'i will beat you', weight: 7 },
    { term: 'go hustle', weight: 6 },
    { term: 'beat you', weight: 5 },
    { term: 'angry', weight: 5 },
    { term: 'stupid', weight: 5 },
    { term: 'fool', weight: 5 },
    { term: 'shut up', weight: 5 },
    { term: 'answer me', weight: 5 },
    { term: 'losing your mind', weight: 5 },
    { term: 'who ate', weight: 4 },
    { term: 'nonsense', weight: 4 },
    { term: 'useless', weight: 4 },
    { term: 'get out', weight: 4 },
    { term: 'my money', weight: 4 },
    { term: 'mad at', weight: 4 },
    { term: 'furious', weight: 4 },
    { term: 'idiot', weight: 5 },
  ],
  scared: [
    { term: 'no beat me', weight: 7 },
    { term: "don't beat me", weight: 7 },
    { term: 'i beg', weight: 6 },
    { term: 'scared', weight: 5 },
    { term: 'please', weight: 4 },
    { term: 'sorry', weight: 4 },
    { term: 'forgive', weight: 4 },
    { term: 'mercy', weight: 4 },
    { term: 'afraid', weight: 4 },
    { term: 'i swear', weight: 3 },
    { term: 'wait', weight: 2 },
    { term: 'put the spoon down', weight: 4 },
  ],
  sad: [
    { term: 'i don die', weight: 7 },
    { term: 'crying', weight: 6 },
    { term: 'sad', weight: 5 },
    { term: 'why', weight: 3 },
    { term: 'tears', weight: 5 },
    { term: 'cry', weight: 4 },
    { term: 'heartbroken', weight: 5 },
    { term: 'hurts', weight: 4 },
    { term: 'miss you', weight: 4 },
    { term: 'alone', weight: 3 },
    { term: 'soaked', weight: 3 },
    { term: 'no one listens', weight: 4 },
    { term: "doesn't anyone listen", weight: 4 },
  ],
  laughing: [
    { term: 'hahaha', weight: 7 },
    { term: 'haha', weight: 6 },
    { term: 'funny', weight: 6 },
    { term: 'lol', weight: 6 },
    { term: 'joke', weight: 6 },
    { term: 'hehe', weight: 5 },
    { term: 'laugh', weight: 5 },
    { term: 'hilarious', weight: 5 },
    { term: 'lmao', weight: 6 },
  ],
  shocked: [
    { term: 'what?!', weight: 7 },
    { term: '450?!', weight: 7 },
    { term: 'eh?!', weight: 7 },
    { term: 'shocked', weight: 6 },
    { term: 'serious?!', weight: 6 },
    { term: 'no way', weight: 5 },
    { term: '450', weight: 4 },
    { term: 'what?', weight: 4 },
    { term: 'eh!', weight: 4 },
    { term: 'are you serious', weight: 5 },
    { term: 'oh my god', weight: 5 },
    { term: 'eish', weight: 4 },
    { term: 'weeh', weight: 4 },
    { term: '?!', weight: 4 },
  ],
};

function getActingCue(speaker: SpeakerRole, emotion: LineEmotion): string {
  if (speaker === 'Mum') {
    switch (emotion) {
      case 'happy':
        return 'Warm cheerful smiling Kenyan mother greeting lovingly, bright friendly uplifting energy, smiling as she speaks, NEVER angry';
      case 'angry':
        return 'Loud furious shouting Kenyan anime mother, explosive maternal anger, high energy yelling';
      case 'scared':
        return 'Nervous worried fearful Kenyan mother speaking softly with trembling concern';
      case 'sad':
        return 'Soft heartbroken weeping Kenyan mother speaking gently through sorrowful tears';
      case 'laughing':
        return 'Hearty joyful Kenyan mother laughing warmly between words, bright happy chuckle';
      case 'shocked':
        return 'Stunned breathless Kenyan mother gasping loudly in wide-eyed disbelief';
    }
  }

  if (speaker === 'Jesse') {
    switch (emotion) {
      case 'happy':
        return 'Cheerful friendly smiling young Kenyan teenage boy speaking warmly in upbeat Nairobi Sheng, bright happy energy';
      case 'angry':
        return 'Loud angry furious Kenyan teenage boy shouting sharply with intense attitude';
      case 'scared':
        return 'Soft scared trembling begging young Kenyan boy pleading nervously in a small panicked voice';
      case 'sad':
        return 'Quiet sad heartbroken young Kenyan boy speaking slowly with sorrowful emotion';
      case 'laughing':
        return 'Joyful young Kenyan boy laughing out loud happily in Nairobi Sheng, amused bright laughter';
      case 'shocked':
        return 'Stunned high-energy gasping Kenyan boy in sheer disbelief, wide-eyed breathless reaction';
    }
  }

  if (speaker === 'Purity') {
    switch (emotion) {
      case 'happy':
        return 'Cheerful smiling bubbly Kenyan teenage girl speaking warmly with bright playful joy';
      case 'angry':
        return 'Loud frustrated angry Kenyan teenage girl snapping sharply with fierce energy';
      case 'scared':
        return 'Soft scared trembling Kenyan teenage girl pleading nervously in a small shaky voice';
      case 'sad':
        return 'Soft crying heartbroken Kenyan teenage girl speaking gently with tearful emotion';
      case 'laughing':
        return 'Bright giggling joyful Kenyan teenage girl laughing happily between words';
      case 'shocked':
        return 'Gasping stunned Kenyan teenage girl reacting in sudden breathless shock';
    }
  }

  switch (emotion) {
    case 'happy':
      return 'Warm uplifting anime storyteller voice with joyful bright tone';
    case 'angry':
      return 'Intense dramatic shouting anime narrator';
    case 'scared':
      return 'Tense nervous hushed anime narrator';
    case 'sad':
      return 'Soft melancholic emotional anime narrator';
    case 'laughing':
      return 'Cheerful amused anime narrator chuckling lightly';
    case 'shocked':
      return 'Dramatic stunned gasping anime narrator';
  }
}

export function classifySmartExpression(
  text: string,
  speaker: SpeakerRole
): SmartExpressionResult {
  const normalized = ` ${text.toLowerCase().trim()} `;

  const scores: Record<LineEmotion, number> = {
    happy: 0,
    angry: 0,
    scared: 0,
    sad: 0,
    laughing: 0,
    shocked: 0,
  };

  (Object.keys(EMOTION_PATTERNS) as LineEmotion[]).forEach((emotion) => {
    for (const rule of EMOTION_PATTERNS[emotion]) {
      if (normalized.includes(rule.term)) {
        scores[emotion] += rule.weight;
      }
    }
  });

  // Priority tie-breaker order: explicit joy/laugh first so greetings stay cheerful
  const order: LineEmotion[] = [
    'laughing',
    'happy',
    'angry',
    'scared',
    'sad',
    'shocked',
  ];

  let bestEmotion: LineEmotion = 'happy'; // Never default to angry or scared!
  let bestScore = 0;

  for (const emotion of order) {
    if (scores[emotion] > bestScore) {
      bestScore = scores[emotion];
      bestEmotion = emotion;
    }
  }

  return {
    emotion: bestEmotion,
    actingCue: getActingCue(speaker, bestEmotion),
    label: EMOTION_LABELS[bestEmotion],
  };
}

export function getPoseForSpeakerAndEmotion(
  speaker: SpeakerRole,
  emotion: LineEmotion
): PoseVariant {
  const charId: CharacterId = speaker === 'Narrator' ? 'Jesse' : speaker;

  if (charId === 'Mum') {
    switch (emotion) {
      case 'happy':
        return 'Mum_happy';
      case 'laughing':
        return 'Mum_laughing';
      case 'angry':
        return 'Mum_shouting';
      case 'sad':
      case 'scared':
        return 'Mum_sad';
      case 'shocked':
        return 'Mum_stern';
    }
  }

  if (charId === 'Jesse') {
    switch (emotion) {
      case 'happy':
        return 'Jesse_happy';
      case 'laughing':
        return 'Jesse_laughing';
      case 'angry':
        return 'Jesse_angry';
      case 'scared':
      case 'sad':
        return 'Jesse_begging';
      case 'shocked':
        return 'Jesse_shocked';
    }
  }

  // Purity
  switch (emotion) {
    case 'happy':
    case 'laughing':
      return 'Purity_playful';
    case 'sad':
    case 'scared':
      return 'Purity_crying';
    case 'angry':
    case 'shocked':
      return 'Purity_dramatic';
  }
}
