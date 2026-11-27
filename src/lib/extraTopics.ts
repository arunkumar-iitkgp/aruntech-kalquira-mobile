import type { ActivityId } from '@/data/activities';
import type { Grade } from '@/theme';
import type { Question } from './questions';
import { pickOne, rand, shuffleList } from './random';

const CURRENCY = '₹';

function textQuestion(
  display: string,
  prompt: string,
  answer: string,
  wrong: string[],
): Question {
  const options = [answer, ...wrong.filter((option) => option !== answer)];
  return {
    display,
    prompt,
    answer,
    choices: shuffleList([...new Set(options)].slice(0, 4)),
  };
}

function numericChoices(answer: number, spread?: number): string[] {
  const set = new Set<number>([answer]);
  const range = spread ?? Math.min(60, Math.max(3, Math.round(Math.abs(answer) * 0.2)));
  let guard = 0;
  while (set.size < 4 && guard++ < 80) {
    const delta = rand(1, range) * (Math.random() < 0.5 ? -1 : 1);
    const candidate = answer + delta;
    if (candidate >= 0 && candidate !== answer) set.add(candidate);
  }
  let next = Math.max(0, answer - 2);
  while (set.size < 4) set.add(next++);
  return shuffleList([...set]).map(String);
}

function numericQuestion(
  display: string,
  prompt: string,
  answer: number,
  spread?: number,
): Question {
  return { display, prompt, answer: String(answer), choices: numericChoices(answer, spread) };
}

function moneyChoices(answer: number): string[] {
  const set = new Set<number>([answer]);
  const range = Math.max(3, Math.round(answer * 0.3));
  let guard = 0;
  while (set.size < 4 && guard++ < 80) {
    const delta = rand(1, range) * (Math.random() < 0.5 ? -1 : 1);
    const candidate = answer + delta;
    if (candidate > 0 && candidate !== answer) set.add(candidate);
  }
  let next = Math.max(1, answer - 2);
  while (set.size < 4) set.add(next++);
  return shuffleList([...set]).map((amount) => `${CURRENCY}${amount}`);
}

function moneyQuestion(display: string, prompt: string, answer: number): Question {
  return {
    display,
    prompt,
    answer: `${CURRENCY}${answer}`,
    choices: moneyChoices(answer),
  };
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
const fractionText = (numerator: number, denominator: number) => `${numerator}/${denominator}`;

function fractionQuestion(
  display: string,
  prompt: string,
  numerator: number,
  denominator: number,
): Question {
  const answer = fractionText(numerator, denominator);
  const wrong = new Set<string>();
  const isEquivalent = (nextNumerator: number, nextDenominator: number) =>
    nextNumerator * denominator === numerator * nextDenominator;
  let guard = 0;

  while (wrong.size < 3 && guard++ < 80) {
    const denominatorDelta = pickOne([0, 0, 0, 0, 1, -1, 2]);
    const numeratorDelta = pickOne([1, -1, 1, -1, 2, -2]);
    const nextDenominator = denominator + denominatorDelta;
    const nextNumerator = numerator + numeratorDelta;
    if (nextDenominator < 2 || nextNumerator < 1 || nextNumerator >= nextDenominator) continue;
    if (isEquivalent(nextNumerator, nextDenominator)) continue;
    const candidate = fractionText(nextNumerator, nextDenominator);
    if (candidate !== answer) wrong.add(candidate);
  }

  let extra = 1;
  let fallbackGuard = 0;
  while (wrong.size < 3 && fallbackGuard++ < 40) {
    const nextNumerator = rand(1, Math.max(1, denominator - 1));
    if (isEquivalent(nextNumerator, denominator)) continue;
    const candidate = fractionText(nextNumerator, denominator);
    if (candidate !== answer) wrong.add(candidate);
    extra++;
  }
  while (wrong.size < 3) {
    const candidate = fractionText(1, denominator + extra + 1);
    if (candidate !== answer) wrong.add(candidate);
    extra++;
  }

  return textQuestion(display, prompt, answer, [...wrong]);
}

/* ------------------------------- Shapes ------------------------------- */

type BankItem = { display: string; prompt: string; answer: string; wrong: string[] };

const SHAPE_BANK: Record<Grade, BankItem[]> = {
  1: [
    { display: '🔺', prompt: 'How many sides does a triangle have?', answer: '3', wrong: ['2', '4', '5'] },
    { display: '🟥', prompt: 'How many sides does a square have?', answer: '4', wrong: ['3', '5', '6'] },
    { display: '▭', prompt: 'How many corners does a rectangle have?', answer: '4', wrong: ['2', '3', '6'] },
    { display: '⚪', prompt: 'How many corners does a circle have?', answer: '0', wrong: ['1', '2', '4'] },
    { display: 'Which shape has 3 sides?', prompt: 'Pick the right shape', answer: 'Triangle', wrong: ['Square', 'Circle', 'Rectangle'] },
    { display: 'Which shape is perfectly round?', prompt: 'Pick the right shape', answer: 'Circle', wrong: ['Square', 'Triangle', 'Rectangle'] },
    { display: 'Which shape has 4 equal sides?', prompt: 'Pick the right shape', answer: 'Square', wrong: ['Rectangle', 'Triangle', 'Circle'] },
    { display: 'Which shape has no corners?', prompt: 'Pick the right shape', answer: 'Circle', wrong: ['Square', 'Triangle', 'Rectangle'] },
    { display: 'How many sides does a rectangle have?', prompt: 'Count the sides', answer: '4', wrong: ['2', '3', '5'] },
    { display: 'Which of these is a 3D shape?', prompt: 'Pick the solid shape', answer: 'Cube', wrong: ['Square', 'Triangle', 'Circle'] },
    { display: 'A ball is shaped like a ___', prompt: 'Pick the solid shape', answer: 'Sphere', wrong: ['Cube', 'Square', 'Circle'] },
    { display: 'Which shape is flat and has 3 corners?', prompt: 'Pick the right shape', answer: 'Triangle', wrong: ['Square', 'Rectangle', 'Circle'] },
  ],
  2: [
    { display: 'Which shape has 5 sides?', prompt: 'Pick the right shape', answer: 'Pentagon', wrong: ['Hexagon', 'Octagon', 'Square'] },
    { display: 'Which shape has 6 sides?', prompt: 'Pick the right shape', answer: 'Hexagon', wrong: ['Pentagon', 'Octagon', 'Square'] },
    { display: 'Which shape has 8 sides?', prompt: 'Pick the right shape', answer: 'Octagon', wrong: ['Hexagon', 'Pentagon', 'Square'] },
    { display: '🧊', prompt: 'How many faces does a cube have?', answer: '6', wrong: ['4', '8', '12'] },
    { display: 'Which 3D shape is round like a ball?', prompt: 'Pick the solid shape', answer: 'Sphere', wrong: ['Cube', 'Cuboid', 'Cylinder'] },
    { display: 'Which shape has 6 square faces?', prompt: 'Pick the solid shape', answer: 'Cube', wrong: ['Cuboid', 'Sphere', 'Cylinder'] },
    { display: 'How many corners does a square have?', prompt: 'Count the corners', answer: '4', wrong: ['3', '5', '6'] },
    { display: 'How many sides does a hexagon have?', prompt: 'Count the sides', answer: '6', wrong: ['5', '7', '8'] },
    { display: 'Which shape has 4 sides but not all equal?', prompt: 'Pick the right shape', answer: 'Rectangle', wrong: ['Square', 'Circle', 'Triangle'] },
    { display: 'A dice is shaped like a ___', prompt: 'Pick the solid shape', answer: 'Cube', wrong: ['Sphere', 'Cylinder', 'Cone'] },
    { display: 'Which shape has 2 flat circular faces?', prompt: 'Pick the solid shape', answer: 'Cylinder', wrong: ['Cone', 'Sphere', 'Cube'] },
    { display: 'Which shape has 3 sides and 3 corners?', prompt: 'Pick the right shape', answer: 'Triangle', wrong: ['Square', 'Pentagon', 'Circle'] },
  ],
  3: [
    { display: '🧊', prompt: 'How many edges does a cube have?', answer: '12', wrong: ['6', '8', '10'] },
    { display: '📦', prompt: 'How many vertices does a cuboid have?', answer: '8', wrong: ['6', '10', '12'] },
    { display: 'How many faces does a cube have?', prompt: 'Count the faces', answer: '6', wrong: ['4', '8', '12'] },
    { display: 'How many vertices does a cube have?', prompt: 'Count the corners', answer: '8', wrong: ['4', '6', '12'] },
    { display: 'Which shape has 5 sides?', prompt: 'Pick the right shape', answer: 'Pentagon', wrong: ['Hexagon', 'Heptagon', 'Octagon'] },
    { display: 'Which shape has 10 sides?', prompt: 'Pick the right shape', answer: 'Decagon', wrong: ['Octagon', 'Hexagon', 'Pentagon'] },
    { display: 'Which 3D shape has 6 rectangular faces?', prompt: 'Pick the solid shape', answer: 'Cuboid', wrong: ['Cube', 'Cylinder', 'Sphere'] },
    { display: 'How many faces does a triangular prism have?', prompt: 'Count the faces', answer: '5', wrong: ['3', '4', '6'] },
    { display: 'How many edges does a square have?', prompt: 'Count the edges', answer: '4', wrong: ['3', '5', '6'] },
    { display: 'How many corners does a triangle have?', prompt: 'Count the corners', answer: '3', wrong: ['2', '4', '5'] },
    { display: 'A shape with 7 sides is called a ___', prompt: 'Pick the right shape', answer: 'Heptagon', wrong: ['Hexagon', 'Octagon', 'Pentagon'] },
    { display: 'How many flat faces does a cylinder have?', prompt: 'Count the flat faces', answer: '2', wrong: ['1', '3', '4'] },
  ],
  4: [
    { display: 'What is the sum of the angles in a triangle?', prompt: 'Choose the answer in degrees', answer: '180°', wrong: ['90°', '270°', '360°'] },
    { display: 'How many degrees are in a right angle?', prompt: 'Choose the answer', answer: '90°', wrong: ['45°', '180°', '360°'] },
    { display: 'An angle smaller than 90° is called ___', prompt: 'Pick the right word', answer: 'Acute', wrong: ['Obtuse', 'Right', 'Reflex'] },
    { display: 'An angle between 90° and 180° is called ___', prompt: 'Pick the right word', answer: 'Obtuse', wrong: ['Acute', 'Right', 'Straight'] },
    { display: 'How many degrees are in a straight angle?', prompt: 'Choose the answer', answer: '180°', wrong: ['90°', '270°', '360°'] },
    { display: 'How many sides does a decagon have?', prompt: 'Count the sides', answer: '10', wrong: ['8', '9', '12'] },
    { display: 'How many lines of symmetry does a square have?', prompt: 'Count the lines', answer: '4', wrong: ['2', '3', '6'] },
    { display: 'A quadrilateral has how many sides?', prompt: 'Count the sides', answer: '4', wrong: ['3', '5', '6'] },
    { display: 'Which triangle has all sides equal?', prompt: 'Pick the right word', answer: 'Equilateral', wrong: ['Isosceles', 'Scalene', 'Right'] },
    { display: 'A shape with all sides equal and 4 right angles is a ___', prompt: 'Pick the right shape', answer: 'Square', wrong: ['Rectangle', 'Rhombus', 'Trapezium'] },
    { display: 'How many faces does a cuboid have?', prompt: 'Count the faces', answer: '6', wrong: ['4', '8', '12'] },
    { display: 'An angle of exactly 90° is called a ___ angle', prompt: 'Pick the right word', answer: 'Right', wrong: ['Acute', 'Obtuse', 'Straight'] },
  ],
  5: [
    { display: 'What is the sum of the angles in a quadrilateral?', prompt: 'Choose the answer in degrees', answer: '360°', wrong: ['180°', '270°', '540°'] },
    { display: 'How many degrees are in a full turn?', prompt: 'Choose the answer', answer: '360°', wrong: ['180°', '270°', '90°'] },
    { display: 'Which triangle has two equal sides?', prompt: 'Pick the right word', answer: 'Isosceles', wrong: ['Equilateral', 'Scalene', 'Right'] },
    { display: 'An angle greater than 180° is called ___', prompt: 'Pick the right word', answer: 'Reflex', wrong: ['Acute', 'Obtuse', 'Straight'] },
    { display: 'How many faces does a triangular prism have?', prompt: 'Count the faces', answer: '5', wrong: ['4', '6', '8'] },
    { display: 'How many edges does a triangular prism have?', prompt: 'Count the edges', answer: '9', wrong: ['6', '8', '12'] },
    { display: 'How many vertices does a triangular prism have?', prompt: 'Count the corners', answer: '6', wrong: ['5', '8', '9'] },
    { display: 'Which triangle has no equal sides?', prompt: 'Pick the right word', answer: 'Scalene', wrong: ['Isosceles', 'Equilateral', 'Right'] },
    { display: 'How many lines of symmetry does an equilateral triangle have?', prompt: 'Count the lines', answer: '3', wrong: ['1', '2', '6'] },
    { display: 'A polygon with 9 sides is called a ___', prompt: 'Pick the right shape', answer: 'Nonagon', wrong: ['Octagon', 'Decagon', 'Heptagon'] },
    { display: 'How many faces does a square pyramid have?', prompt: 'Count all the faces', answer: '5', wrong: ['4', '6', '8'] },
    { display: 'An angle of exactly 180° is called a ___ angle', prompt: 'Pick the right word', answer: 'Straight', wrong: ['Right', 'Reflex', 'Acute'] },
  ],
};

function shapes(grade: Grade): Question {
  const item = pickOne(SHAPE_BANK[grade]);
  return textQuestion(item.display, item.prompt, item.answer, item.wrong);
}

/* -------------------------------- Time -------------------------------- */

const CLOCK_EMOJI = ['🕛', '🕐', '🕑', '🕒', '🕓', '🕔', '🕕', '🕖', '🕗', '🕘', '🕙', '🕚'];
const pad = (value: number) => String(value).padStart(2, '0');

function normalizeTime(hour: number, minute: number) {
  const total = ((Math.round(hour * 60 + minute) % 1440) + 1440) % 1440;
  return { hour: Math.floor(total / 60) % 24, minute: total % 60 };
}

function hour12(hour: number): number {
  return ((hour % 12) + 12) % 12 || 12;
}

function time12(hour: number, minute: number): string {
  const normalized = normalizeTime(hour, minute);
  const suffix = normalized.hour < 12 ? 'AM' : 'PM';
  return `${hour12(normalized.hour)}:${pad(normalized.minute)} ${suffix}`;
}

function time24(hour: number, minute: number): string {
  const normalized = normalizeTime(hour, minute);
  return `${pad(normalized.hour)}:${pad(normalized.minute)}`;
}

function durationText(hours: number, minutes: number): string {
  return `${hours} hour${hours === 1 ? '' : 's'} ${minutes} minute${minutes === 1 ? '' : 's'}`;
}

function clockChoices12(hour: number, minute: number): string[] {
  const answer = time12(hour, minute);
  const options = [
    answer,
    time12(hour, minute + 5),
    time12(hour, minute - 5),
    time12(hour + 1, minute),
    time12(hour - 1, minute),
    time12(hour, minute + 15),
  ];
  return shuffleList([...new Set(options)].slice(0, 4));
}

function clockChoices24(hour: number, minute: number): string[] {
  const answer = time24(hour, minute);
  const options = [
    answer,
    time24(hour + 1, minute),
    time24(hour - 1, minute),
    time24(hour, minute + 5),
    time24(hour, minute - 5),
  ];
  return shuffleList([...new Set(options)].slice(0, 4));
}

/**
 * Minute-hand-only clock question: the hour hand is hidden and the child reads
 * how many minutes past the hour the minute hand shows.
 */
function minuteHandQuestion(marks: number[]): Question {
  const mark = pickOne(marks);
  const minutes = mark * 5;
  return {
    ...textQuestion(
      `Minute hand at ${mark}`,
      'How many minutes past the hour is it?',
      String(minutes),
      [minutes + 5, minutes - 5, minutes + 10].map(String),
    ),
    clock: { hour: 12, minute: minutes, minuteOnly: true },
  };
}

function time(grade: Grade): Question {
  if (grade === 1) {
    const kind = rand(1, 4);
    if (kind === 1) {
      const hour = rand(1, 12);
      const answer = `${hour12(hour)}:00`;
      return {
        ...textQuestion(CLOCK_EMOJI[hour % 12], 'What time does this clock show?', answer, [
          `${hour12(hour + 1)}:00`,
          `${hour12(hour - 1)}:00`,
          `${hour12(hour)}:30`,
        ]),
        clock: { hour, minute: 0 },
      };
    }
    if (kind === 2) {
      return textQuestion('1 week', 'How many days are in a week?', '7', ['5', '6', '10']);
    }
    if (kind === 3) {
      return textQuestion('1 year', 'How many months are in a year?', '12', ['10', '11', '24']);
    }
    return textQuestion('1 day', 'How many hours are in a day?', '24', ['12', '20', '30']);
  }

  if (grade === 2) {
    const kind = rand(1, 6);
    if (kind === 1) {
      const hour = rand(1, 12);
      return textQuestion(`Half past ${hour}`, 'Choose the correct time', `${hour12(hour)}:30`, [
        `${hour12(hour)}:00`,
        `${hour12(hour)}:15`,
        `${hour12(hour + 1)}:30`,
      ]);
    }
    if (kind === 2) {
      const hour = rand(1, 12);
      return textQuestion(`Quarter past ${hour}`, 'Choose the correct time', `${hour12(hour)}:15`, [
        `${hour12(hour)}:30`,
        `${hour12(hour)}:45`,
        `${hour12(hour + 1)}:15`,
      ]);
    }
    if (kind === 3) {
      const hour = rand(1, 12);
      return textQuestion(`30 minutes after ${hour}:00`, 'What time is it?', `${hour12(hour)}:30`, [
        `${hour12(hour)}:00`,
        `${hour12(hour)}:45`,
        `${hour12(hour + 1)}:00`,
      ]);
    }
    if (kind === 4) {
      return textQuestion('1 hour', 'How many minutes are in an hour?', '60', ['30', '45', '100']);
    }
    if (kind === 5) {
      return textQuestion('September', 'How many days are in September?', '30', ['28', '29', '31']);
    }
    return textQuestion('February', 'How many days are in February (not a leap year)?', '28', ['27', '29', '30']);
  }

  if (grade === 3) {
    const kind = rand(1, 5);
    if (kind === 1) {
      return minuteHandQuestion([3, 4, 6, 9]);
    }
    if (kind === 2) {
      const hour = rand(8, 11);
      const minute = pickOne([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50]);
      const add = pickOne([10, 15, 20, 25, 35]);
      const end = normalizeTime(hour, minute + add);
      return textQuestion(
        `${time12(hour, minute)} + ${add} minutes`,
        'What time will it be?',
        time12(end.hour, end.minute),
        clockChoices12(end.hour, end.minute).filter((value) => value !== time12(end.hour, end.minute)),
      );
    }
    if (kind === 3) {
      const hour = rand(3, 9);
      return textQuestion(`20 minutes before ${hour}:00`, 'What time was it?', `${hour12(hour - 1)}:40`, [
        `${hour12(hour)}:20`,
        `${hour12(hour)}:40`,
        `${hour12(hour - 1)}:20`,
      ]);
    }
    if (kind === 4) {
      return textQuestion('A quarter of an hour', 'How many minutes is that?', '15', ['10', '20', '30']);
    }
    return textQuestion('A leap year', 'How many days are in a leap year?', '366', ['365', '364', '367']);
  }

  if (grade === 4) {
    const kind = rand(1, 7);
    if (kind === 1) {
      const hour = rand(1, 11);
      const minute = pickOne([0, 15, 30, 45]);
      const answer = time24(hour + 12, minute);
      return textQuestion(
        `${time12(hour + 12, minute)}`,
        'Write this time in 24-hour format',
        answer,
        clockChoices24(hour + 12, minute).filter((value) => value !== answer),
      );
    }
    if (kind === 2) {
      const hour = rand(13, 23);
      const minute = pickOne([0, 15, 30, 45]);
      const answer = time12(hour, minute);
      return textQuestion(
        time24(hour, minute),
        'Write this time in 12-hour format',
        answer,
        clockChoices12(hour, minute).filter((value) => value !== answer),
      );
    }
    if (kind === 3) {
      const hour = rand(8, 10);
      const minute = rand(5, 35);
      const duration = rand(10, Math.min(45, 55 - minute));
      return numericQuestion(
        `${hour12(hour)}:${pad(minute)} to ${hour12(hour)}:${pad(minute + duration)}`,
        'How many minutes is it?',
        duration,
        Math.max(3, Math.round(duration / 3)),
      );
    }
    if (kind === 4) {
      const hour = pickOne([5, 6, 7, 8]);
      const minute = pickOne([30, 45]);
      const hours = pickOne([1, 2]);
      const minutes = pickOne([15, 30]);
      const end = normalizeTime(hour + 12, minute + hours * 60 + minutes);
      return textQuestion(
        `A film starts at ${time12(hour + 12, minute)} and runs for ${durationText(hours, minutes)}.`,
        'When does the film end?',
        time12(end.hour, end.minute),
        clockChoices12(end.hour, end.minute).filter((value) => value !== time12(end.hour, end.minute)),
      );
    }
    if (kind === 5) {
      const hour = pickOne([9, 10, 11]);
      return textQuestion(
        `2 hours after ${time12(hour, 30)}`,
        'What time will it be?',
        time12(hour + 2, 30),
        clockChoices12(hour + 2, 30).filter((value) => value !== time12(hour + 2, 30)),
      );
    }
    if (kind === 7) {
      return minuteHandQuestion([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    }
    const extraMinutes = pickOne([15, 30, 45]);
    return numericQuestion(
      `2 hours and ${extraMinutes} minutes`,
      'How many minutes in total?',
      2 * 60 + extraMinutes,
      15,
    );
  }

  const kind = rand(1, 7);
  if (kind === 1) {
    const startHour = rand(7, 10);
    const startMinute = pickOne([5, 10, 15, 20, 35, 40, 45, 50]);
    const hours = rand(1, 4);
    const minutes = pickOne([5, 10, 15, 20, 25, 30, 35, 40, 45, 50]);
    const end = normalizeTime(startHour, startMinute + hours * 60 + minutes);
    return textQuestion(
      `A train leaves at ${time24(startHour, startMinute)} and reaches at ${time24(end.hour, end.minute)}.`,
      'How long is the journey?',
      durationText(hours, minutes),
      [
        durationText(hours + 1, minutes),
        durationText(hours, minutes > 10 ? minutes - 10 : minutes + 10),
        durationText(Math.max(1, hours - 1), minutes + 10),
        durationText(hours, minutes + 10),
      ],
    );
  }
  if (kind === 2) {
    const h1 = rand(1, 3);
    const m1 = pickOne([15, 30, 45]);
    const h2 = rand(1, 2);
    const m2 = pickOne([15, 30, 45]);
    const total = normalizeTime(h1 + h2, m1 + m2);
    const addHours = h1 + h2 + Math.floor((m1 + m2) / 60);
    return textQuestion(
      `${durationText(h1, m1)} + ${durationText(h2, m2)}`,
      'Add the times',
      durationText(addHours, total.minute),
      [
        durationText(addHours + 1, total.minute),
        durationText(addHours, total.minute + 15),
        durationText(addHours - 1, total.minute),
        durationText(addHours, total.minute + 30),
      ],
    );
  }
  if (kind === 3) {
    const hours = rand(1, 3);
    const minutes = pickOne([10, 20, 25, 40, 50]);
    return numericQuestion(
      `${durationText(hours, minutes)}`,
      'How many minutes is that?',
      hours * 60 + minutes,
      20,
    );
  }
  if (kind === 4) {
    const hour = pickOne([3, 4, 5, 6]);
    const minute = pickOne([25, 35, 45]);
    const add = pickOne([20, 40, 50]);
    const end = normalizeTime(hour + 12, minute + add);
    return textQuestion(
      `${time12(hour + 12, minute)} + ${add} minutes`,
      'What time will it be?',
      time12(end.hour, end.minute),
      clockChoices12(end.hour, end.minute).filter((value) => value !== time12(end.hour, end.minute)),
    );
  }
  if (kind === 5) {
    return textQuestion('A full day', 'How many hours are there?', '24', ['12', '20', '36']);
  }
  if (kind === 7) {
    return minuteHandQuestion([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  }
  return textQuestion('A century', 'How many years are there?', '100', ['10', '50', '1000']);
}

/* -------------------------------- Money -------------------------------- */

function money(grade: Grade): Question {
  if (grade === 1) {
    const kind = rand(1, 3);
    if (kind === 1) {
      const coins = shuffleList([1, 2, 5, 10]).slice(0, 2);
      return moneyQuestion(
        `${CURRENCY}${coins[0]} + ${CURRENCY}${coins[1]} = ?`,
        'How much money in all?',
        coins[0] + coins[1],
      );
    }
    if (kind === 2) {
      const a = pickOne([1, 2, 5]);
      const b = pickOne([2, 5, 10]);
      return moneyQuestion(
        `A toffee costs ${CURRENCY}${a} and a pencil costs ${CURRENCY}${b}.`,
        'What is the total cost?',
        a + b,
      );
    }
    const a = rand(2, 9);
    const b = rand(1, 5);
    return moneyQuestion(
      `${CURRENCY}${a} + ${CURRENCY}${b} = ?`,
      'Add the money',
      a + b,
    );
  }

  if (grade === 2) {
    const kind = rand(1, 4);
    if (kind === 1) {
      const a = rand(15, 60);
      const b = rand(5, 35);
      return moneyQuestion(`${CURRENCY}${a} + ${CURRENCY}${b} = ?`, 'Add the money', a + b);
    }
    if (kind === 2) {
      const price = rand(15, 80);
      return moneyQuestion(
        `A toy costs ${CURRENCY}${price}. You pay ${CURRENCY}100.`,
        'How much change do you get?',
        100 - price,
      );
    }
    if (kind === 3) {
      const book = rand(25, 55);
      const pen = rand(8, 20);
      return moneyQuestion(
        `A book costs ${CURRENCY}${book} and a pen costs ${CURRENCY}${pen}.`,
        'What is the total cost?',
        book + pen,
      );
    }
    const have = rand(40, 90);
    const spend = rand(10, have - 5);
    return moneyQuestion(
      `You have ${CURRENCY}${have} and spend ${CURRENCY}${spend}.`,
      'How much money is left?',
      have - spend,
    );
  }

  if (grade === 3) {
    const kind = rand(1, 4);
    if (kind === 1) {
      const count = rand(3, 8);
      const price = rand(5, 25);
      return moneyQuestion(
        `${count} pencils at ${CURRENCY}${price} each.`,
        'What is the total cost?',
        count * price,
      );
    }
    if (kind === 2) {
      const price = rand(25, 85);
      return moneyQuestion(
        `You buy a game for ${CURRENCY}${price} and pay ${CURRENCY}100.`,
        'How much change do you get?',
        100 - price,
      );
    }
    if (kind === 3) {
      const a = rand(120, 480);
      const b = rand(45, Math.min(120, a - 10));
      return moneyQuestion(`${CURRENCY}${a} − ${CURRENCY}${b} = ?`, 'Subtract the money', a - b);
    }
    const bag = rand(60, 150);
    const water = rand(15, 45);
    return moneyQuestion(
      `A bag costs ${CURRENCY}${bag} and a bottle costs ${CURRENCY}${water}.`,
      'What is the total cost?',
      bag + water,
    );
  }

  if (grade === 4) {
    const kind = rand(1, 4);
    if (kind === 1) {
      const pens = rand(2, 5);
      const penPrice = rand(10, 25);
      const notebook = rand(30, 60);
      const total = pens * penPrice + notebook;
      return moneyQuestion(
        `${pens} pens at ${CURRENCY}${penPrice} each and 1 notebook at ${CURRENCY}${notebook}.`,
        'What is the total cost?',
        total,
      );
    }
    if (kind === 2) {
      const first = rand(120, 300);
      const second = rand(90, 190);
      return moneyQuestion(
        `You have ${CURRENCY}500. You buy items for ${CURRENCY}${first} and ${CURRENCY}${second}.`,
        'How much change do you get?',
        500 - first - second,
      );
    }
    if (kind === 3) {
      const count = rand(6, 15);
      const price = rand(8, 20);
      return moneyQuestion(
        `${count} chocolates at ${CURRENCY}${price} each.`,
        'What is the total cost?',
        count * price,
      );
    }
    const shirt = rand(200, 450);
    const shoes = rand(250, 500);
    return moneyQuestion(
      `A shirt costs ${CURRENCY}${shirt} and shoes cost ${CURRENCY}${shoes}.`,
      'What is the total cost?',
      shirt + shoes,
    );
  }

  const kind = rand(1, 5);
  if (kind === 1) {
    const shirt = rand(350, 550);
    const trousers = rand(500, 800);
    return moneyQuestion(
      `A shirt costs ${CURRENCY}${shirt} and trousers cost ${CURRENCY}${trousers}.`,
      'What is the total cost?',
      shirt + trousers,
    );
  }
  if (kind === 2) {
    const total = rand(600, 900);
    return moneyQuestion(
      `You pay ${CURRENCY}1000 for an item costing ${CURRENCY}${total}.`,
      'How much change do you get?',
      1000 - total,
    );
  }
  if (kind === 3) {
    const friends = rand(3, 8);
    const each = rand(40, 120);
    return moneyQuestion(
      `${friends} friends share ${CURRENCY}${friends * each} equally.`,
      'How much does each friend get?',
      each,
    );
  }
  if (kind === 4) {
    const price = rand(900, 1400);
    const have = rand(500, price - 100);
    return moneyQuestion(
      `A bag costs ${CURRENCY}${price}. You have ${CURRENCY}${have}.`,
      'How much more money do you need?',
      price - have,
    );
  }
  const books = rand(2, 4);
  const bookPrice = rand(90, 150);
  const pens = rand(2, 5);
  const penPrice = rand(20, 50);
  return moneyQuestion(
    `${books} books at ${CURRENCY}${bookPrice} each and ${pens} pens at ${CURRENCY}${penPrice} each.`,
    'What is the total cost?',
    books * bookPrice + pens * penPrice,
  );
}

/* ------------------------------ Fractions ------------------------------ */

function fractionOf(grade: Grade): Question {
  const options =
    grade === 2
      ? [
          { numerator: 1, denominator: 2, whole: pickOne([6, 8, 10, 12, 20]) },
          { numerator: 1, denominator: 4, whole: pickOne([8, 12, 16, 20]) },
          { numerator: 1, denominator: 3, whole: pickOne([9, 12, 15, 18]) },
        ]
      : grade === 3
        ? [
            { numerator: 3, denominator: 4, whole: pickOne([12, 16, 20, 24]) },
            { numerator: 2, denominator: 3, whole: pickOne([9, 12, 18, 21]) },
            { numerator: 2, denominator: 5, whole: pickOne([10, 15, 20, 25]) },
            { numerator: 3, denominator: 5, whole: pickOne([15, 20, 25, 30]) },
          ]
        : [
            { numerator: 3, denominator: 8, whole: pickOne([16, 24, 32, 40]) },
            { numerator: 5, denominator: 6, whole: pickOne([12, 18, 24, 30]) },
            { numerator: 4, denominator: 5, whole: pickOne([15, 20, 25, 30]) },
          ];
  const item = pickOne(options.filter((option) => (option.whole * option.numerator) % option.denominator === 0));
  const answer = (item.whole * item.numerator) / item.denominator;
  return numericQuestion(
    `${fractionText(item.numerator, item.denominator)} of ${item.whole} = ?`,
    'Find the fraction of the number',
    answer,
    Math.max(3, Math.round(answer / 2)),
  );
}

function largestFraction(): Question {
  const byValue = new Map<number, string>();
  let guard = 0;
  while (byValue.size < 4 && guard++ < 100) {
    const denominator = pickOne([2, 3, 4, 5, 6, 8, 10]);
    const numerator = rand(1, denominator - 1);
    byValue.set(numerator / denominator, fractionText(numerator, denominator));
  }
  const fractions = [...byValue.values()];
  let best = fractions[0];
  let bestValue = -1;
  for (const value of byValue.keys()) {
    if (value > bestValue) {
      bestValue = value;
      best = byValue.get(value) ?? best;
    }
  }
  return {
    display: 'Which fraction is the largest?',
    prompt: 'Compare the fractions',
    answer: best,
    choices: shuffleList(fractions),
  };
}

function likeFraction(grade: Grade, operation: 'add' | 'subtract'): Question {
  for (let attempt = 0; attempt < 80; attempt++) {
    const denominator = pickOne(grade === 3 ? [4, 5, 6, 8] : [5, 6, 8, 10]);
    const first = rand(1, denominator - 1);
    const second = rand(1, denominator - 1);
    const result = operation === 'add' ? first + second : first - second;
    if (result <= 0 || result >= denominator) continue;
    if (gcd(result, denominator) !== 1) continue;
    return fractionQuestion(
      `${first}/${denominator} ${operation === 'add' ? '+' : '−'} ${second}/${denominator} = ?`,
      operation === 'add' ? 'Add the fractions' : 'Subtract the fractions',
      result,
      denominator,
    );
  }
  return fractionQuestion('1/4 + 2/4 = ?', 'Add the fractions', 3, 4);
}

function unlikeFraction(_grade: Grade, operation: 'add' | 'subtract'): Question {
  for (let attempt = 0; attempt < 80; attempt++) {
    const base = pickOne([2, 3, 4, 5]);
    const denominator = base * 2;
    const first = rand(1, base - 1);
    const second = rand(1, denominator - 1);
    const result = operation === 'add' ? first * 2 + second : first * 2 - second;
    if (result <= 0 || result >= denominator) continue;
    if (gcd(result, denominator) !== 1) continue;
    return fractionQuestion(
      `${first}/${base} ${operation === 'add' ? '+' : '−'} ${second}/${denominator} = ?`,
      operation === 'add' ? 'Add the fractions' : 'Subtract the fractions',
      result,
      denominator,
    );
  }
  return fractionQuestion('1/2 + 1/4 = ?', 'Add the fractions', 3, 4);
}

function simplifyFraction(): Question {
  for (let attempt = 0; attempt < 80; attempt++) {
    const denominator = pickOne([3, 4, 5, 6, 7, 8, 9, 10]);
    const numerator = rand(1, denominator - 1);
    if (gcd(numerator, denominator) !== 1) continue;
    const multiplier = rand(2, 4);
    return fractionQuestion(
      `${numerator * multiplier}/${denominator * multiplier}`,
      'Write the fraction in simplest form',
      numerator,
      denominator,
    );
  }
  return fractionQuestion('4/8', 'Write the fraction in simplest form', 1, 2);
}

function fractions(grade: Grade): Question {
  if (grade === 2) {
    const kind = rand(1, 3);
    if (kind === 1) return fractionOf(grade);
    if (kind === 2) {
      return textQuestion('How many halves make one whole?', 'Choose the answer', '2', ['1', '3', '4']);
    }
    return textQuestion('Which fraction is one half?', 'Pick the right fraction', '1/2', [
      '1/3',
      '2/3',
      '3/4',
    ]);
  }

  if (grade === 3) {
    const kind = rand(1, 5);
    if (kind === 1) return fractionOf(grade);
    if (kind === 2) return largestFraction();
    if (kind === 3) {
      const denominator = pickOne([2, 3, 4, 5]);
      const multiplier = rand(2, 4);
      const numerator = rand(1, denominator - 1);
      return numericQuestion(
        `${numerator}/${denominator} = ?/${denominator * multiplier}`,
        'Find the missing numerator',
        numerator * multiplier,
        Math.max(3, numerator * multiplier / 2),
      );
    }
    if (kind === 4) {
      return textQuestion('Which fraction means one quarter?', 'Pick the right fraction', '1/4', [
        '1/2',
        '1/3',
        '3/4',
      ]);
    }
    return textQuestion(
      'A pizza is cut into 4 equal slices. You eat 1 slice.',
      'What fraction of the pizza is left?',
      '3/4',
      ['1/4', '1/2', '2/4'],
    );
  }

  if (grade === 4) {
    const kind = rand(1, 5);
    if (kind === 1) return fractionOf(grade);
    if (kind === 2) return likeFraction(grade, 'add');
    if (kind === 3) return likeFraction(grade, 'subtract');
    if (kind === 4) return largestFraction();
    const denominator = pickOne([3, 4, 5, 6]);
    const multiplier = rand(2, 4);
    const numerator = rand(1, denominator - 1);
    return numericQuestion(
      `${numerator}/${denominator} = ?/${denominator * multiplier}`,
      'Find the missing numerator',
      numerator * multiplier,
      Math.max(3, numerator * multiplier / 2),
    );
  }

  const kind = rand(1, 4);
  if (kind === 1) return simplifyFraction();
  if (kind === 2) return unlikeFraction(grade, 'add');
  if (kind === 3) return unlikeFraction(grade, 'subtract');
  return largestFraction();
}

/* ------------------------------ Dispatcher ----------------------------- */

export function makeTopicQuestion(grade: Grade, activity: ActivityId): Question | null {
  switch (activity) {
    case 'shapes':
      return shapes(grade);
    case 'time':
      return time(grade);
    case 'money':
      return money(grade);
    case 'fractions':
      return fractions(grade);
    default:
      return null;
  }
}
