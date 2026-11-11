/**
 * Default test-series bank for Classes 1–5.
 *
 * These papers live on the server (and are copied into Firestore by
 * `scripts/seed-content.mjs`) so the app fetches tests instead of shipping them
 * in the APK. Questions are generated deterministically when this module is
 * imported, which keeps a re-seed idempotent.
 *
 * A paper is:
 *   {
 *     id, grade, subject, title, description, durationMinutes, version,
 *     questions: [{ id, prompt, display, choices, answer }]
 *   }
 */

const DAY_MS = 24 * 60 * 60 * 1000;
export const BANK_VERSION = 1;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function between(random, min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

function shuffle(random, values) {
  const copy = [...values];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Four unique choices that always include the right answer. */
function numericChoices(random, answer, spread = 3) {
  const values = new Set([String(answer)]);
  let guard = 0;
  while (values.size < 4 && guard < 50) {
    guard += 1;
    const offset = between(random, 1, Math.max(2, spread));
    const candidate = answer - offset >= 0 ? answer - offset : answer + offset;
    values.add(String(candidate));
  }
  while (values.size < 4) values.add(String(answer + values.size));
  return shuffle(random, [...values]);
}

function numberQuestion(random, id, prompt, display, answer, spread = 3) {
  return {
    id,
    prompt,
    display,
    choices: numericChoices(random, answer, spread),
    answer: String(answer),
  };
}

function choiceQuestion(random, id, prompt, display, answer, distractors) {
  return {
    id,
    prompt,
    display,
    choices: shuffle(random, [...new Set([...distractors, answer])]),
    answer,
  };
}

const CLASS_RANGE = { 1: 18, 2: 60, 3: 250, 4: 2000, 5: 20000 };

const SHAPES = [
  { display: '🔺', prompt: 'How many sides does a triangle have?', answer: 3 },
  { display: '🟥', prompt: 'How many sides does a square have?', answer: 4 },
  { display: '⬠', prompt: 'How many sides does a pentagon have?', answer: 5 },
  { display: '⬡', prompt: 'How many sides does a hexagon have?', answer: 6 },
];

function mathsQuestionList(grade, paperNumber) {
  const random = mulberry32(grade * 1009 + paperNumber * 97 + 11);
  const max = CLASS_RANGE[grade];
  const questions = [];

  for (let i = 0; i < 3; i += 1) {
    const a = between(random, 2, max);
    const b = between(random, 2, Math.max(3, Math.floor(max / 2)));
    questions.push(
      numberQuestion(random, `q${questions.length + 1}`, 'Add the numbers.', `${a} + ${b}`, a + b, 3),
    );
  }

  for (let i = 0; i < 2; i += 1) {
    const a = between(random, 4, max + 4);
    const b = between(random, 1, Math.max(3, Math.floor(a / 2)));
    questions.push(
      numberQuestion(
        random,
        `q${questions.length + 1}`,
        'Subtract the smaller number.',
        `${a} − ${b}`,
        a - b,
        3,
      ),
    );
  }

  if (grade >= 2) {
    const tables = grade === 2 ? [2, 3, 5, 10] : grade === 3 ? [2, 3, 4, 5, 6, 7, 8, 9] : [6, 7, 8, 9, 12];
    const table = tables[between(random, 0, tables.length - 1)];
    const times = between(random, 2, grade >= 4 ? 12 : 10);
    questions.push(
      numberQuestion(
        random,
        `q${questions.length + 1}`,
        'Multiply.',
        `${table} × ${times}`,
        table * times,
        4,
      ),
    );

    const divisor = between(random, 2, 9);
    const quotient = between(random, 2, 10);
    questions.push(
      numberQuestion(
        random,
        `q${questions.length + 1}`,
        'Divide equally.',
        `${divisor * quotient} ÷ ${divisor}`,
        quotient,
        3,
      ),
    );
  } else {
    const count = between(random, 3, 10);
    questions.push(
      choiceQuestion(
        random,
        `q${questions.length + 1}`,
        'Count the apples.',
        '🍎'.repeat(count),
        String(count),
        numericChoices(random, count, 2).filter((value) => value !== String(count)).slice(0, 3),
      ),
    );
    const next = between(random, 1, 9);
    questions.push(
      numberQuestion(
        random,
        `q${questions.length + 1}`,
        'How many stars do you see?',
        '⭐'.repeat(next),
        next,
        2,
      ),
    );
  }

  const left = between(random, 2, Math.max(3, Math.floor(max / 2)));
  const right = left + between(random, -2, 2);
  const operator = left > right ? '>' : left < right ? '<' : '=';
  questions.push({
    id: `q${questions.length + 1}`,
    prompt: 'Which sign makes this true?',
    display: `${left} ? ${right}`,
    choices: ['=', '>', '<'],
    answer: operator,
  });

  const price = between(random, 5, grade >= 3 ? 400 : 40);
  const paid = price + between(random, 5, grade >= 3 ? 100 : 20);
  questions.push(
    numberQuestion(
      random,
      `q${questions.length + 1}`,
      `A toy costs ₹${price}. You pay ₹${paid}. How much change do you get?`,
      '💰',
      paid - price,
      5,
    ),
  );

  const shape = SHAPES[between(random, 0, SHAPES.length - 1)];
  questions.push({
    id: `q${questions.length + 1}`,
    prompt: shape.prompt,
    display: shape.display,
    choices: ['3', '4', '5', '6'],
    answer: String(shape.answer),
  });

  const start = between(random, 1, grade >= 4 ? 200 : 20);
  const step = between(random, 2, grade >= 4 ? 25 : 5);
  const sequence = [start, start + step, start + 2 * step, start + 3 * step];
  questions.push({
    id: `q${questions.length + 1}`,
    prompt: 'Find the missing number in the pattern.',
    display: `${sequence[0]}, ${sequence[1]}, ${sequence[2]}, ?`,
    choices: numericChoices(random, sequence[3], step),
    answer: String(sequence[3]),
  });

  return questions.slice(0, 10).map((question, index) => ({ ...question, id: `q${index + 1}` }));
}

const WORDS = {
  1: ['cat', 'dog', 'sun', 'hat', 'mat', 'pig', 'ball', 'book'],
  2: ['apple', 'chair', 'water', 'house', 'plant', 'bread', 'green', 'happy'],
  3: ['garden', 'monkey', 'yellow', 'pencil', 'school', 'orange', 'rabbit', 'window'],
  4: ['teacher', 'morning', 'kitchen', 'library', 'journey', 'picture', 'country', 'holiday'],
  5: ['beautiful', 'important', 'adventure', 'different', 'knowledge', 'umbrella', 'yesterday', 'wonderful'],
};

const VOWELS = 'aeiou';

function vowelCount(word) {
  return [...word].filter((letter) => VOWELS.includes(letter)).length;
}

/** Swap two neighbouring letters to make a plausible wrong spelling. */
function misspell(random, word) {
  const letters = [...word];
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const index = between(random, 0, letters.length - 2);
    if (letters[index] === letters[index + 1]) continue;
    [letters[index], letters[index + 1]] = [letters[index + 1], letters[index]];
    const candidate = letters.join('');
    if (candidate !== word) return candidate;
  }
  return `${word}s`;
}

function englishPaper(grade) {
  const random = mulberry32(grade * 7919 + 41);
  const words = WORDS[grade];
  const questions = [];

  const addLetterQuestion = (offset) => {
    const code = between(random, 67, 87);
    const answerCode = code + offset;
    const letter = String.fromCharCode(code);
    const choices = new Set([String.fromCharCode(answerCode)]);
    let guard = 0;
    while (choices.size < 4 && guard < 30) {
      guard += 1;
      const candidate = between(random, 65, 90);
      choices.add(String.fromCharCode(candidate));
    }
    const before = offset < 0;
    questions.push({
      id: `q${questions.length + 1}`,
      prompt: before
        ? 'Which letter comes just before this one?'
        : 'Which letter comes just after this one?',
      display: letter,
      choices: shuffle(random, [...choices]),
      answer: String.fromCharCode(answerCode),
    });
  };

  addLetterQuestion(1);
  addLetterQuestion(-1);

  for (let i = 0; i < 2; i += 1) {
    const word = words[between(random, 0, words.length - 1)];
    const count = vowelCount(word);
    questions.push({
      id: `q${questions.length + 1}`,
      prompt: `How many vowels are in “${word}”?`,
      display: word,
      choices: numericChoices(random, count, 2),
      answer: String(count),
    });
  }

  // Four words with four different starting letters.
  for (let i = 0; i < 2; i += 1) {
    const pool = [];
    for (const word of words) {
      if (!pool.some((entry) => entry[0] === word[0])) pool.push(word);
      if (pool.length === 4) break;
    }
    const correct = pool[i % pool.length];
    questions.push({
      id: `q${questions.length + 1}`,
      prompt: `Which word starts with “${correct[0].toUpperCase()}”?`,
      display: correct[0].toUpperCase(),
      choices: shuffle(random, pool),
      answer: correct,
    });
    words.push(words.shift());
  }

  for (let i = 0; i < 2; i += 1) {
    const word = words[between(random, 0, words.length - 1)];
    const options = new Set([word]);
    let guard = 0;
    while (options.size < 4 && guard < 30) {
      guard += 1;
      options.add(misspell(random, word));
    }
    let extra = 1;
    while (options.size < 4) options.add(`${word}${'s'.repeat(extra++)}`);
    questions.push({
      id: `q${questions.length + 1}`,
      prompt: 'Which spelling is correct?',
      display: '✏️',
      choices: shuffle(random, [...options]),
      answer: word,
    });
  }

  const fillers = [
    choiceQuestion(random, 'q9', 'Which letter is a vowel?', '🅰️', 'A', ['B', 'D', 'M']),
    choiceQuestion(random, 'q10', 'Which letter is a consonant?', '🔤', 'B', ['A', 'E', 'I']),
  ];

  return [...questions.slice(0, 8), ...fillers].map((question, index) => ({
    ...question,
    id: `q${index + 1}`,
  }));
}

const EVS = {
  1: [
    ['Which animal says “meow”?', 'Cat', ['Dog', 'Cow', 'Duck']],
    ['How many legs does a bird have?', '2', ['3', '4', '6']],
    ['Which one is a fruit?', 'Apple', ['Potato', 'Onion', 'Carrot']],
    ['What do we drink when we are thirsty?', 'Water', ['Sand', 'Oil', 'Milk']],
    ['Which season is very cold?', 'Winter', ['Summer', 'Spring', 'Monsoon']],
    ['Which body part do we use to see?', 'Eyes', ['Ears', 'Nose', 'Hands']],
    ['Where does a fish live?', 'Water', ['Tree', 'Nest', 'Cave']],
    ['Which one is a vegetable?', 'Carrot', ['Mango', 'Banana', 'Grapes']],
    ['What colour are leaves usually?', 'Green', ['Blue', 'Black', 'Pink']],
    ['How many days are in a week?', '7', ['5', '6', '8']],
  ],
  2: [
    ['Which animal gives us milk?', 'Cow', ['Lion', 'Tiger', 'Fox']],
    ['Which is the largest animal?', 'Blue whale', ['Elephant', 'Horse', 'Camel']],
    ['What do plants need to grow?', 'Sunlight', ['Plastic', 'Stones', 'Sugar']],
    ['Which sense organ helps us smell?', 'Nose', ['Eye', 'Ear', 'Tongue']],
    ['How many months are in a year?', '12', ['10', '11', '13']],
    ['Which animal lives in a nest?', 'Bird', ['Fish', 'Cow', 'Frog']],
    ['What is a baby dog called?', 'Puppy', ['Kitten', 'Calf', 'Chick']],
    ['Which one gives us light during the day?', 'Sun', ['Moon', 'Star', 'Lamp']],
    ['Which is a healthy snack?', 'Fruit', ['Candy', 'Chips', 'Cola']],
    ['Which one is a water animal?', 'Fish', ['Camel', 'Goat', 'Hen']],
  ],
  3: [
    ['Which part of a plant makes food?', 'Leaf', ['Root', 'Stem', 'Flower']],
    ['Which gas do we breathe in?', 'Oxygen', ['Carbon dioxide', 'Nitrogen', 'Helium']],
    ['Which animal is a mammal?', 'Dolphin', ['Shark', 'Frog', 'Snake']],
    ['What forms when water vapour cools?', 'Clouds', ['Fire', 'Sand', 'Soil']],
    ['Which is a renewable source of energy?', 'Sunlight', ['Coal', 'Petrol', 'Diesel']],
    ['Which organ pumps blood?', 'Heart', ['Lungs', 'Liver', 'Brain']],
    ['Which animal eats only plants?', 'Cow', ['Lion', 'Tiger', 'Wolf']],
    ['How many continents are there?', '7', ['5', '6', '8']],
    ['Which direction does the sun rise?', 'East', ['West', 'North', 'South']],
    ['What do bees make?', 'Honey', ['Milk', 'Silk', 'Wool']],
  ],
  4: [
    ['Which planet is closest to the Sun?', 'Mercury', ['Venus', 'Earth', 'Mars']],
    ['Which is the hardest natural substance?', 'Diamond', ['Gold', 'Iron', 'Wood']],
    ['Which part of a plant absorbs water?', 'Root', ['Leaf', 'Flower', 'Fruit']],
    ['What is the boiling point of water at sea level?', '100°C', ['50°C', '75°C', '120°C']],
    ['Which animal undergoes metamorphosis?', 'Butterfly', ['Cow', 'Dog', 'Cat']],
    ['Which is the largest ocean?', 'Pacific', ['Atlantic', 'Indian', 'Arctic']],
    ['What do we call animals that eat plants and flesh?', 'Omnivores', ['Herbivores', 'Carnivores', 'Decomposers']],
    ['Which gas do plants release during photosynthesis?', 'Oxygen', ['Carbon dioxide', 'Nitrogen', 'Hydrogen']],
    ['Which is a renewable resource?', 'Wind', ['Coal', 'Petroleum', 'Natural gas']],
    ['Which organ helps digest food?', 'Stomach', ['Heart', 'Lungs', 'Kidney']],
  ],
  5: [
    ['Which is the largest planet?', 'Jupiter', ['Saturn', 'Earth', 'Neptune']],
    ['What is the powerhouse of the cell?', 'Mitochondria', ['Nucleus', 'Ribosome', 'Vacuole']],
    ['Which force pulls objects towards Earth?', 'Gravity', ['Friction', 'Magnetism', 'Tension']],
    ['Which material conducts electricity?', 'Copper', ['Rubber', 'Wood', 'Plastic']],
    ['Which layer of Earth do we live on?', 'Crust', ['Core', 'Mantle', 'Outer core']],
    ['What is the process by which plants make food?', 'Photosynthesis', ['Respiration', 'Digestion', 'Transpiration']],
    ['Which vitamin do we get from sunlight?', 'Vitamin D', ['Vitamin A', 'Vitamin B', 'Vitamin C']],
    ['Which is a non-renewable resource?', 'Petroleum', ['Wind', 'Sunlight', 'Water']],
    ['What causes day and night?', "Earth's rotation", ["Earth's tilt", 'The Moon', 'The Sun moving']],
    ['Which blood cells fight infection?', 'White blood cells', ['Red blood cells', 'Platelets', 'Plasma']],
  ],
};

function evsPaper(grade) {
  return EVS[grade].map(([prompt, answer, distractors], index) => ({
    id: `q${index + 1}`,
    prompt,
    display: '🌍',
    choices: shuffle(mulberry32(grade * 97 + index), [answer, ...distractors]),
    answer,
  }));
}

const SUBJECT_META = {
  maths: { label: 'Maths', emoji: '➕', description: 'Numbers, shapes, money and patterns' },
  english: { label: 'English', emoji: '🔤', description: 'Letters, vowels and spelling' },
  evs: { label: 'EVS', emoji: '🌍', description: 'Animals, plants, body and nature' },
};

function paper({ id, grade, subject, number, questions, durationMinutes }) {
  const meta = SUBJECT_META[subject];
  return {
    id,
    grade,
    subject,
    title: `${meta.label} Practice ${number}`,
    description: meta.description,
    durationMinutes,
    version: BANK_VERSION,
    questions,
  };
}

let cached = null;

/** All default papers, in a stable order (Class 1 first). */
export function buildDefaultPapers() {
  if (cached) return cached;
  const papers = [];

  for (let grade = 1; grade <= 5; grade += 1) {
    papers.push(
      paper({
        id: `class-${grade}-maths-1`,
        grade,
        subject: 'maths',
        number: 1,
        questions: mathsQuestionList(grade, 1),
        durationMinutes: 15,
      }),
    );
    papers.push(
      paper({
        id: `class-${grade}-maths-2`,
        grade,
        subject: 'maths',
        number: 2,
        questions: mathsQuestionList(grade, 2),
        durationMinutes: 15,
      }),
    );
    papers.push(
      paper({
        id: `class-${grade}-english`,
        grade,
        subject: 'english',
        number: 1,
        questions: englishPaper(grade),
        durationMinutes: 12,
      }),
    );
    papers.push(
      paper({
        id: `class-${grade}-evs`,
        grade,
        subject: 'evs',
        number: 1,
        questions: evsPaper(grade),
        durationMinutes: 12,
      }),
    );
  }

  cached = papers;
  return papers;
}

export function subjectMeta(subject) {
  return SUBJECT_META[subject] ?? { label: subject, emoji: '📘', description: '' };
}

export const PAPER_TTL_MS = DAY_MS;
