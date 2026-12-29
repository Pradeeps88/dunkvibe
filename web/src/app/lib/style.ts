// Body shape from the scan, and what to wear for it from the DUNK VIBES range. The rules are the classic stylist ones:
// balance the outline, keep lines long and clean, and let colour lead the eye where you want it.
import type { FitProfile } from './fit';

export type BodyShape = 'apple' | 'pear' | 'hourglass' | 'rectangle' | 'inverted' | 'athletic';
export type Outfit = { tee: string; jeans: 'straight' | 'baggy'; name: string; why: string };
export type StyleAdvice = { shape: BodyShape; label: string; summary: string; tips: string[]; outfits: Outfit[]; avoid: string };

const ADVICE: Record<BodyShape, Omit<StyleAdvice, 'shape'>> = {
  apple: {
    label: 'Apple (fuller through the middle)',
    summary: 'Your frame carries most of its volume at the waist, with a slimmer hip and leg. The goal is one long, clean vertical line.',
    tips: ['Dark solid tees (black, navy) in a regular fit: skimming, never clinging.', 'Wear tees untucked, ending at the hip, so the line runs straight down.', 'Straight-fit mid-blue jeans balance the top half and keep the leg sharp.', 'Go tonal: a dark tee with mid-blue denim reads expensive and calm.'],
    avoid: 'Very tight tees and cropped lengths, which draw a line across the middle.',
    outfits: [
      { tee: 'black', jeans: 'straight', name: 'Black tee, straight blue jeans', why: 'The cleanest silhouette there is: dark on top, a straight leg, nothing breaking the line.' },
      { tee: 'navy', jeans: 'straight', name: 'Navy tee, straight blue jeans', why: 'Tonal blues look deliberate and polished, and navy is softer than black in daylight.' },
    ],
  },
  pear: {
    label: 'Pear (hips wider than chest)',
    summary: 'Your hips are your widest point. Bring the eye up and add structure to the shoulders, while keeping the lower half sleek.',
    tips: ['Richer colour on top (maroon, olive) draws the eye up to your face.', 'A regular-fit tee with a crisp shoulder broadens the top half a touch.', 'Straight-fit jeans skim the hips and fall clean to the ankle.', 'Tuck the front of the tee to show your waist.'],
    avoid: 'Wide, light-wash jeans that add volume exactly where you have most.',
    outfits: [
      { tee: 'maroon', jeans: 'straight', name: 'Maroon tee, straight blue jeans', why: 'Deep colour up top, a clean straight leg below: balanced and quietly rich.' },
      { tee: 'olive', jeans: 'straight', name: 'Olive tee, straight blue jeans', why: 'Earthy olive and mid-blue denim is a classic, effortless pairing.' },
    ],
  },
  hourglass: {
    label: 'Hourglass (balanced, defined waist)',
    summary: 'Chest and hips are balanced with a clearly smaller waist. Show the waist and keep everything else streamlined.',
    tips: ['Regular-fit tees with the front tucked show your waist.', 'Straight jeans with a clean waistband keep the proportions you already have.', 'Any colour works; solid colours look most polished.', 'Choose your usual size rather than sizing up: extra fabric hides your shape.'],
    avoid: 'Boxy, oversized cuts that hide the waist.',
    outfits: [
      { tee: 'black', jeans: 'straight', name: 'Black tee, straight blue jeans', why: 'A tucked black tee and straight denim frame your waist simply.' },
      { tee: 'maroon', jeans: 'straight', name: 'Maroon tee, straight blue jeans', why: 'Rich colour and a defined waist: elegant without trying.' },
    ],
  },
  rectangle: {
    label: 'Rectangle (straight up and down)',
    summary: 'Chest, waist and hips are close in size. Create shape and movement with cut and proportion.',
    tips: ['Baggy light-wash jeans add movement and shape below.', 'A half-tucked regular tee creates a waist.', 'Contrast works for you: a deeper tee with lighter denim.', 'Oversized tees (coming soon) layered over relaxed denim suit your frame well.'],
    avoid: 'Head-to-toe tight fits, which emphasise straight lines.',
    outfits: [
      { tee: 'olive', jeans: 'baggy', name: 'Olive tee, baggy light blue jeans', why: 'Relaxed volume below and colour up top add shape and ease.' },
      { tee: 'navy', jeans: 'baggy', name: 'Navy tee, baggy light blue jeans', why: 'Deep navy against light denim gives a crisp, modern contrast.' },
    ],
  },
  inverted: {
    label: 'Inverted triangle (shoulders and chest broader than hips)',
    summary: 'Your upper body is broader than your hips. Soften the top and add a little volume below to balance.',
    tips: ['Dark tees (black, navy) keep the shoulders understated.', 'Baggy light-wash jeans add weight to the lower half and balance your frame.', 'Regular fit across the chest: never tight.', 'Keep the tee untucked for an easy, straight line.'],
    avoid: 'Bright, tight tops with skinny legs, which make the top look heavier.',
    outfits: [
      { tee: 'navy', jeans: 'baggy', name: 'Navy tee, baggy light blue jeans', why: 'Dark top, lighter and fuller leg: the classic balance for your shape.' },
      { tee: 'black', jeans: 'baggy', name: 'Black tee, baggy light blue jeans', why: 'Strong contrast, relaxed proportions: a clean streetwear look.' },
    ],
  },
  athletic: {
    label: 'Athletic (V-shape, defined waist)',
    summary: 'Broad chest and a narrower waist. Show the shape without strain.',
    tips: ['Regular-fit tees in your exact size sit cleanly on the chest and fall straight.', 'Straight-fit jeans keep the look sharp and balanced.', 'Any colour works; solid black or olive looks premium.', 'Avoid sizing up for room: the extra fabric hides your build.'],
    avoid: 'Very loose tees and very skinny jeans together.',
    outfits: [
      { tee: 'olive', jeans: 'straight', name: 'Olive tee, straight blue jeans', why: 'Shows your build with an easy, rugged palette.' },
      { tee: 'black', jeans: 'straight', name: 'Black tee, straight blue jeans', why: 'Sharp, minimal and strong.' },
    ],
  },
};

/** Classic body-shape rules on chest (bust), waist and hip girths. */
export function bodyShape(f: Pick<FitProfile, 'chest' | 'waist' | 'hip' | 'shape'>): StyleAdvice {
  const { chest: c, waist: w, hip: h } = f;
  const women = f.shape === 'women' || (f.shape === '' && h > c * 1.02);
  let shape: BodyShape;
  if (women) {
    shape = w >= 0.85 * Math.max(c, h) && w >= 0.9 * c ? 'apple'
      : Math.abs(c - h) <= 0.05 * h && w <= 0.75 * Math.max(c, h) ? 'hourglass'
      : h - c > 0.05 * c ? 'pear'
      : c - h > 0.05 * h ? 'inverted'
      : 'rectangle';
  } else {
    shape = w >= 0.96 * c || w >= 0.98 * h ? 'apple'
      : c >= 1.2 * w ? 'athletic'
      : c - h > 0.06 * h ? 'inverted'
      : h > c * 1.04 ? 'pear'
      : 'rectangle';
  }
  return { shape, ...ADVICE[shape] };
}
