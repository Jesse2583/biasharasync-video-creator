import { BackgroundId, CharacterId, PoseVariant } from '../types';

export const POSE_ASSETS: Record<
  PoseVariant,
  {
    pose: PoseVariant;
    character: CharacterId;
    label: string;
    imageUrl: string;
    mouthX: number;
    mouthY: number;
    mouthW: number;
    skinColor: string;
    hasSunglasses: boolean;
    eyesClosed?: boolean;
    leftEyeX?: number;
    rightEyeX?: number;
    eyeY?: number;
    eyeW?: number;
  }
> = {
  Jesse_happy: {
    pose: 'Jesse_happy',
    character: 'Jesse',
    label: 'Happy & waving',
    imageUrl: '/src/assets/images/ds_jesse_happy_1796506016684.jpg',
    mouthX: 0.455,
    mouthY: 0.342,
    mouthW: 0.072,
    skinColor: '#8B4F33',
    hasSunglasses: false,
    eyesClosed: true,
  },
  Jesse_laughing: {
    pose: 'Jesse_laughing',
    character: 'Jesse',
    label: 'Laughing belly hold',
    imageUrl: '/src/assets/images/ds_jesse_laughing_1796506017078.jpg',
    mouthX: 0.585,
    mouthY: 0.305,
    mouthW: 0.082,
    skinColor: '#8B4F33',
    hasSunglasses: false,
    eyesClosed: true,
  },
  Jesse_angry: {
    pose: 'Jesse_angry',
    character: 'Jesse',
    label: 'Angry shouting & pointing',
    imageUrl: '/src/assets/images/ds_jesse_angry_1796506018855.jpg',
    mouthX: 0.515,
    mouthY: 0.358,
    mouthW: 0.078,
    skinColor: '#7A4A32',
    hasSunglasses: true,
  },
  Jesse_begging: {
    pose: 'Jesse_begging',
    character: 'Jesse',
    label: 'Scared / Begging with tears',
    imageUrl: '/src/assets/images/ds_jesse_begging_1796504831969.jpg',
    mouthX: 0.5,
    mouthY: 0.405,
    mouthW: 0.06,
    skinColor: '#7A4A32',
    hasSunglasses: false,
    leftEyeX: 0.435,
    rightEyeX: 0.565,
    eyeY: 0.315,
    eyeW: 0.055,
  },
  Jesse_shocked: {
    pose: 'Jesse_shocked',
    character: 'Jesse',
    label: 'Shocked disbelief',
    imageUrl: '/src/assets/images/ds_jesse_shocked_1796504832165.jpg',
    mouthX: 0.555,
    mouthY: 0.382,
    mouthW: 0.065,
    skinColor: '#7A4A32',
    hasSunglasses: true,
  },
  Jesse_cool: {
    pose: 'Jesse_cool',
    character: 'Jesse',
    label: 'Cool Nairobi Sheng',
    imageUrl: '/src/assets/images/char_jesse_1796501696505.jpg',
    mouthX: 0.5,
    mouthY: 0.326,
    mouthW: 0.052,
    skinColor: '#7B4B32',
    hasSunglasses: true,
  },
  Mum_happy: {
    pose: 'Mum_happy',
    character: 'Mum',
    label: 'Happy smile & wave',
    imageUrl: '/src/assets/images/ds_mum_happy_1796506016162.jpg',
    mouthX: 0.505,
    mouthY: 0.285,
    mouthW: 0.075,
    skinColor: '#7B4730',
    hasSunglasses: false,
    leftEyeX: 0.445,
    rightEyeX: 0.565,
    eyeY: 0.215,
    eyeW: 0.045,
  },
  Mum_laughing: {
    pose: 'Mum_laughing',
    character: 'Mum',
    label: 'Laughing belly hold',
    imageUrl: '/src/assets/images/ds_mum_laughing_1796506017062.jpg',
    mouthX: 0.495,
    mouthY: 0.282,
    mouthW: 0.088,
    skinColor: '#7B4730',
    hasSunglasses: false,
    eyesClosed: true,
  },
  Mum_sad: {
    pose: 'Mum_sad',
    character: 'Mum',
    label: 'Sad with tears',
    imageUrl: '/src/assets/images/ds_mum_sad_1796506018665.jpg',
    mouthX: 0.565,
    mouthY: 0.415,
    mouthW: 0.058,
    skinColor: '#5B3527',
    hasSunglasses: false,
    leftEyeX: 0.535,
    rightEyeX: 0.655,
    eyeY: 0.292,
    eyeW: 0.048,
  },
  Mum_shouting: {
    pose: 'Mum_shouting',
    character: 'Mum',
    label: 'Angry shouting & pointing',
    imageUrl: '/src/assets/images/ds_mum_shouting_1796504833930.jpg',
    mouthX: 0.535,
    mouthY: 0.465,
    mouthW: 0.085,
    skinColor: '#6E3F2B',
    hasSunglasses: false,
    leftEyeX: 0.48,
    rightEyeX: 0.605,
    eyeY: 0.352,
    eyeW: 0.055,
  },
  Mum_stern: {
    pose: 'Mum_stern',
    character: 'Mum',
    label: 'Shocked / Serious',
    imageUrl: '/src/assets/images/ds_mum_stern_1796504833171.jpg',
    mouthX: 0.5,
    mouthY: 0.285,
    mouthW: 0.058,
    skinColor: '#6E3F2B',
    hasSunglasses: false,
    leftEyeX: 0.452,
    rightEyeX: 0.548,
    eyeY: 0.214,
    eyeW: 0.045,
  },
  Mum_warm: {
    pose: 'Mum_warm',
    character: 'Mum',
    label: 'Classic Mum',
    imageUrl: '/src/assets/images/char_mum_1796501695438.jpg',
    mouthX: 0.5,
    mouthY: 0.278,
    mouthW: 0.068,
    skinColor: '#7A4630',
    hasSunglasses: false,
    leftEyeX: 0.452,
    rightEyeX: 0.548,
    eyeY: 0.214,
    eyeW: 0.045,
  },
  Purity_playful: {
    pose: 'Purity_playful',
    character: 'Purity',
    label: 'Happy smile',
    imageUrl: '/src/assets/images/char_purity_1796501697198.jpg',
    mouthX: 0.484,
    mouthY: 0.322,
    mouthW: 0.065,
    skinColor: '#6E3E2A',
    hasSunglasses: false,
    leftEyeX: 0.432,
    rightEyeX: 0.532,
    eyeY: 0.256,
    eyeW: 0.048,
  },
  Purity_crying: {
    pose: 'Purity_crying',
    character: 'Purity',
    label: 'Sad crying tears',
    imageUrl: '/src/assets/images/ds_purity_crying_1796504833808.jpg',
    mouthX: 0.5,
    mouthY: 0.398,
    mouthW: 0.065,
    skinColor: '#6C3D2A',
    hasSunglasses: false,
    eyesClosed: true,
  },
  Purity_dramatic: {
    pose: 'Purity_dramatic',
    character: 'Purity',
    label: 'Shocked / Fierce',
    imageUrl: '/src/assets/images/ds_purity_dramatic_1796504834399.jpg',
    mouthX: 0.505,
    mouthY: 0.388,
    mouthW: 0.064,
    skinColor: '#6C3D2A',
    hasSunglasses: false,
    leftEyeX: 0.445,
    rightEyeX: 0.562,
    eyeY: 0.295,
    eyeW: 0.056,
  },
};

export const CHARACTER_ASSETS: Record<
  CharacterId,
  {
    id: CharacterId;
    name: string;
    role: string;
    traits: string;
    voiceLabel: string;
    accentColor: string;
    defaultPose: PoseVariant;
    imageUrl: string;
  }
> = {
  Jesse: {
    id: 'Jesse',
    name: 'Jesse',
    role: 'Curly hair · Sunglasses · Black jacket',
    traits: 'Smart story expressions',
    voiceLabel: 'Your voice + dynamic mood',
    accentColor: '#60A5FA',
    defaultPose: 'Jesse_happy',
    imageUrl: '/src/assets/images/ds_jesse_happy_1796506016684.jpg',
  },
  Mum: {
    id: 'Mum',
    name: 'Mum',
    role: 'Short hair · Leso & apron',
    traits: 'Smart story expressions',
    voiceLabel: 'Kenyan Mum AI (Matches mood)',
    accentColor: '#C084FC',
    defaultPose: 'Mum_happy',
    imageUrl: '/src/assets/images/ds_mum_happy_1796506016162.jpg',
  },
  Purity: {
    id: 'Purity',
    name: 'Purity',
    role: 'Braids · Yellow hoodie · Headphones',
    traits: 'Smart story expressions',
    voiceLabel: 'Kenyan Teen AI (Matches mood)',
    accentColor: '#FBBF24',
    defaultPose: 'Purity_playful',
    imageUrl: '/src/assets/images/char_purity_1796501697198.jpg',
  },
};

export const BACKGROUND_ASSETS: Record<
  BackgroundId,
  {
    id: BackgroundId;
    label: string;
    ambienceLabel: string;
    imageUrl: string | null;
    rainIntensity: number;
  }
> = {
  Market: {
    id: 'Market',
    label: 'Market',
    ambienceLabel: 'Crowd & night stalls',
    imageUrl: '/src/assets/images/bg_market_1796501698268.jpg',
    rainIntensity: 0.75,
  },
  Kitchen: {
    id: 'Kitchen',
    label: 'Kitchen',
    ambienceLabel: 'Cooking steam & sizzle',
    imageUrl: '/src/assets/images/bg_kitchen_1796501698172.jpg',
    rainIntensity: 0.3,
  },
  'Street at Night': {
    id: 'Street at Night',
    label: 'Street at Night',
    ambienceLabel: 'Heavy Nairobi rain',
    imageUrl: '/src/assets/images/bg_street_1796501698936.jpg',
    rainIntensity: 1.0,
  },
  'Living Room': {
    id: 'Living Room',
    label: 'Living Room',
    ambienceLabel: 'Quiet night indoor',
    imageUrl: null,
    rainIntensity: 0.25,
  },
};

export const STORY_PRESETS = [
  {
    title: 'Morning Mood Swing',
    characters: 'All' as const,
    background: 'Kitchen' as BackgroundId,
    script: `Mum: Hallo, how are you this morning? Love you both!
Jesse: Haha Mum that joke was so funny, thank you!
Purity: Wait 450?! Why are eggs crying expensive today?!`,
  },
  {
    title: 'Eggs at 450 Bob',
    characters: 'All' as const,
    background: 'Market' as BackgroundId,
    script: `Jesse: Mum please, I beg you no beat me!
Mum: Where is my money?! Are you a fool? I will beat you!
Purity: Why is everyone crying, I don die today!`,
  },
  {
    title: 'Midnight Kitchen',
    characters: 'All' as const,
    background: 'Kitchen' as BackgroundId,
    script: `Mum: Good morning Jesse, well done cleaning the kitchen!
Jesse: Thank you Mum, I am so happy you liked it!
Mum: Wait... where is my money on the table?!`,
  },
];

export const DEFAULT_JESSE_SAMPLE_PHRASE =
  "Hey I'm Jesse, eggs at 450 bob, Mum are you serious?";
