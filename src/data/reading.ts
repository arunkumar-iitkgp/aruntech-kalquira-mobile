import type { Grade } from '@/theme';

export type ReadingQuestion = {
  prompt: string;
  /** Options in a stable order; `answer` must be one of them. */
  choices: string[];
  answer: string;
  explanation: string;
};

export type ReadingPassage = {
  id: string;
  grade: Grade;
  title: string;
  text: string;
  questions: ReadingQuestion[];
};

/**
 * Passages are grouped by class. Class 1 is very short and simple; each class
 * adds longer sentences, richer words and one extra inference step.
 */
export const READING_PASSAGES: ReadingPassage[] = [
  /* ------------------------------- Class 1 ------------------------------ */
  {
    id: 'g1-lion',
    grade: 1,
    title: 'The Lion',
    text: 'I am a lion. I live in a den. I am big and strong. I eat meat.',
    questions: [
      {
        prompt: 'Where does the lion live?',
        choices: ['in a den', 'in a nest', 'in a pond'],
        answer: 'in a den',
        explanation: 'The passage says, "I live in a den."',
      },
      {
        prompt: 'What does the lion eat?',
        choices: ['meat', 'grass', 'fruits'],
        answer: 'meat',
        explanation: 'The last line says, "I eat meat."',
      },
      {
        prompt: 'How is the lion?',
        choices: ['big and strong', 'small and weak', 'tiny and shy'],
        answer: 'big and strong',
        explanation: 'The passage says, "I am big and strong."',
      },
    ],
  },
  {
    id: 'g1-cat',
    grade: 1,
    title: 'My Cat',
    text: 'I have a cat. Her name is Mimi. She is white and soft. She likes milk.',
    questions: [
      {
        prompt: 'What is the name of the cat?',
        choices: ['Mimi', 'Momo', 'Meena'],
        answer: 'Mimi',
        explanation: 'The passage says, "Her name is Mimi."',
      },
      {
        prompt: 'What colour is Mimi?',
        choices: ['white', 'black', 'brown'],
        answer: 'white',
        explanation: 'The passage says, "She is white and soft."',
      },
      {
        prompt: 'What does Mimi like?',
        choices: ['milk', 'mango', 'rice'],
        answer: 'milk',
        explanation: 'The last line says, "She likes milk."',
      },
    ],
  },
  {
    id: 'g1-sun',
    grade: 1,
    title: 'The Sun',
    text: 'The sun is up. The sky is blue. I see one red kite. The kite is high.',
    questions: [
      {
        prompt: 'What colour is the sky?',
        choices: ['blue', 'red', 'green'],
        answer: 'blue',
        explanation: 'The passage says, "The sky is blue."',
      },
      {
        prompt: 'How many kites can you see?',
        choices: ['one', 'two', 'three'],
        answer: 'one',
        explanation: 'The passage says, "I see one red kite."',
      },
      {
        prompt: 'Where is the kite?',
        choices: ['high', 'low', 'in a box'],
        answer: 'high',
        explanation: 'The last line says, "The kite is high."',
      },
    ],
  },
  {
    id: 'g1-bird',
    grade: 1,
    title: 'The Little Bird',
    text: 'A little bird sits on a tree. It is yellow. It can sing. I like the bird.',
    questions: [
      {
        prompt: 'Where does the bird sit?',
        choices: ['on a tree', 'on a bed', 'in a cup'],
        answer: 'on a tree',
        explanation: 'The passage says, "A little bird sits on a tree."',
      },
      {
        prompt: 'What colour is the bird?',
        choices: ['yellow', 'blue', 'pink'],
        answer: 'yellow',
        explanation: 'The passage says, "It is yellow."',
      },
      {
        prompt: 'What can the bird do?',
        choices: ['sing', 'swim', 'read'],
        answer: 'sing',
        explanation: 'The passage says, "It can sing."',
      },
    ],
  },

  /* ------------------------------- Class 2 ------------------------------ */
  {
    id: 'g2-cow',
    grade: 2,
    title: 'The Cow',
    text: 'My name is Ganga. I am a cow. I live on a farm with my calf. I eat green grass. I give sweet milk every morning.',
    questions: [
      {
        prompt: 'Where does Ganga live?',
        choices: ['on a farm', 'in a den', 'in a pond'],
        answer: 'on a farm',
        explanation: 'The passage says, "I live on a farm with my calf."',
      },
      {
        prompt: 'What does Ganga eat?',
        choices: ['green grass', 'meat', 'mangoes'],
        answer: 'green grass',
        explanation: 'The passage says, "I eat green grass."',
      },
      {
        prompt: 'When does Ganga give milk?',
        choices: ['every morning', 'at night', 'every Sunday'],
        answer: 'every morning',
        explanation: 'The last line says, "I give sweet milk every morning."',
      },
    ],
  },
  {
    id: 'g2-rain',
    grade: 2,
    title: 'A Rainy Day',
    text: 'It is raining today. Rohan puts on his red raincoat. He takes his small blue umbrella. He jumps in the puddles and laughs.',
    questions: [
      {
        prompt: 'What colour is Rohan\'s raincoat?',
        choices: ['red', 'blue', 'green'],
        answer: 'red',
        explanation: 'The passage says, "Rohan puts on his red raincoat."',
      },
      {
        prompt: 'What does Rohan do in the puddles?',
        choices: ['he jumps', 'he sleeps', 'he reads'],
        answer: 'he jumps',
        explanation: 'The passage says, "He jumps in the puddles and laughs."',
      },
      {
        prompt: 'Why does Rohan take an umbrella?',
        choices: ['Because it is raining', 'Because it is very hot', 'Because it is snowing'],
        answer: 'Because it is raining',
        explanation: 'The first line says, "It is raining today," so he needs an umbrella.',
      },
    ],
  },
  {
    id: 'g2-tree',
    grade: 2,
    title: 'The Mango Tree',
    text: 'A mango tree grows in our garden. It is tall and green. In summer it gives us sweet mangoes. Many birds build their nests in it.',
    questions: [
      {
        prompt: 'Where does the mango tree grow?',
        choices: ['in our garden', 'on the road', 'in a pot'],
        answer: 'in our garden',
        explanation: 'The first line says, "A mango tree grows in our garden."',
      },
      {
        prompt: 'When does the tree give sweet mangoes?',
        choices: ['in summer', 'in winter', 'in the night'],
        answer: 'in summer',
        explanation: 'The passage says, "In summer it gives us sweet mangoes."',
      },
      {
        prompt: 'What do the birds do in the tree?',
        choices: ['build their nests', 'swim', 'play cricket'],
        answer: 'build their nests',
        explanation: 'The passage says, "Many birds build their nests in it."',
      },
    ],
  },
  {
    id: 'g2-helmet',
    grade: 2,
    title: 'The New Bicycle',
    text: 'Meera got a new bicycle on her birthday. It is red with a silver bell. Her father says, "Always wear a helmet when you ride." Meera rings the bell and smiles.',
    questions: [
      {
        prompt: 'What did Meera get on her birthday?',
        choices: ['a new bicycle', 'a new book', 'a new cat'],
        answer: 'a new bicycle',
        explanation: 'The first line says, "Meera got a new bicycle on her birthday."',
      },
      {
        prompt: 'What must Meera always wear when she rides?',
        choices: ['a helmet', 'a scarf', 'a hat'],
        answer: 'a helmet',
        explanation: 'Her father says, "Always wear a helmet when you ride."',
      },
      {
        prompt: 'What colour is the bicycle?',
        choices: ['red', 'silver', 'black'],
        answer: 'red',
        explanation: 'The passage says, "It is red with a silver bell."',
      },
    ],
  },

  /* ------------------------------- Class 3 ------------------------------ */
  {
    id: 'g3-squirrel',
    grade: 3,
    title: 'The Hungry Squirrel',
    text: 'One morning, a small brown squirrel found a big nut near the old wall. She held it tight and ran up the tree. Another squirrel saw the nut and asked for a share. The first squirrel thought for a moment and then broke the nut into two equal parts. They ate together and became friends.',
    questions: [
      {
        prompt: 'What did the squirrel find near the old wall?',
        choices: ['a big nut', 'a shiny coin', 'a red flower'],
        answer: 'a big nut',
        explanation: 'The passage says she "found a big nut near the old wall."',
      },
      {
        prompt: 'What did the first squirrel do with the nut?',
        choices: [
          'She broke it into two equal parts',
          'She hid it under a stone',
          'She threw it away',
        ],
        answer: 'She broke it into two equal parts',
        explanation: 'The passage says she "broke the nut into two equal parts."',
      },
      {
        prompt: 'How did the story end?',
        choices: ['They became friends', 'They fought', 'They slept'],
        answer: 'They became friends',
        explanation: 'The last line says, "They ate together and became friends."',
      },
      {
        prompt: 'What does this story teach us?',
        choices: ['Sharing makes friends', 'Nuts are always hard', 'Never climb trees'],
        answer: 'Sharing makes friends',
        explanation: 'When the squirrel shared her nut, the two squirrels became friends.',
      },
    ],
  },
  {
    id: 'g3-garden',
    grade: 3,
    title: 'The School Garden',
    text: 'Every Friday, Class 3 waters the school garden. Last week, the children planted tomato seeds in two small beds. They put the beds near the wall so they get morning sunlight. Today, tiny green leaves are coming out of the soil. The teacher says the plants will need water and care all summer.',
    questions: [
      {
        prompt: 'Which class waters the school garden?',
        choices: ['Class 3', 'Class 1', 'Class 5'],
        answer: 'Class 3',
        explanation: 'The first line says, "Every Friday, Class 3 waters the school garden."',
      },
      {
        prompt: 'What did the children plant last week?',
        choices: ['tomato seeds', 'mango trees', 'rose plants'],
        answer: 'tomato seeds',
        explanation: 'The passage says, "the children planted tomato seeds in two small beds."',
      },
      {
        prompt: 'Why did they put the beds near the wall?',
        choices: ['to get morning sunlight', 'to keep them safe from rain', 'to make them look pretty'],
        answer: 'to get morning sunlight',
        explanation: 'The passage says they put the beds near the wall "so they get morning sunlight."',
      },
      {
        prompt: 'What do the plants need all summer?',
        choices: ['water and care', 'only music', 'new seeds'],
        answer: 'water and care',
        explanation: 'The teacher says the plants "will need water and care all summer."',
      },
    ],
  },
  {
    id: 'g3-kite',
    grade: 3,
    title: 'The Kite Festival',
    text: 'On a windy Sunday, the children of the village fly colourful kites on the hill. Arjun made his own kite using paper, sticks and string. His kite has a long red tail. When the wind lifted it high into the sky, all the children clapped. Arjun was proud because he had made it by himself.',
    questions: [
      {
        prompt: 'Where do the children fly their kites?',
        choices: ['on the hill', 'near the river', 'inside the school'],
        answer: 'on the hill',
        explanation: 'The passage says they fly kites "on the hill."',
      },
      {
        prompt: 'What did Arjun use to make his kite?',
        choices: ['paper, sticks and string', 'cloth, leaves and rope', 'plastic, glass and glue'],
        answer: 'paper, sticks and string',
        explanation: 'The passage says he used "paper, sticks and string."',
      },
      {
        prompt: 'Why was Arjun proud?',
        choices: [
          'Because he made the kite by himself',
          'Because he won a race',
          'Because his kite was the biggest',
        ],
        answer: 'Because he made the kite by himself',
        explanation: 'The last line says he was proud "because he had made it by himself."',
      },
      {
        prompt: 'What made the kite go high?',
        choices: ['the wind', 'the hill', 'the string'],
        answer: 'the wind',
        explanation: 'The passage says, "When the wind lifted it high into the sky."',
      },
    ],
  },
  {
    id: 'g3-robot',
    grade: 3,
    title: 'The Helpful Robot',
    text: 'Neha built a small toy robot for her science fair. She used an old box, two bottle caps and a battery. The robot could roll forward and blink two blue lights. During the fair, it rolled off the table and hit the floor. Neha picked it up, fixed one wheel and made it roll again. The judges liked her idea of fixing it instead of giving up.',
    questions: [
      {
        prompt: 'What did Neha build for the science fair?',
        choices: ['a toy robot', 'a model bridge', 'a paper plane'],
        answer: 'a toy robot',
        explanation: 'The first line says, "Neha built a small toy robot for her science fair."',
      },
      {
        prompt: 'What could the robot do?',
        choices: [
          'roll forward and blink two blue lights',
          'sing songs and dance',
          'write and draw',
        ],
        answer: 'roll forward and blink two blue lights',
        explanation: 'The passage says it "could roll forward and blink two blue lights."',
      },
      {
        prompt: 'What happened to the robot during the fair?',
        choices: ['It rolled off the table', 'It stopped talking', 'It lost a light'],
        answer: 'It rolled off the table',
        explanation: 'The passage says it "rolled off the table and hit the floor."',
      },
      {
        prompt: 'Why did the judges like Neha\'s idea?',
        choices: [
          'She fixed her robot instead of giving up',
          'Her robot was the most expensive',
          'She painted her robot red',
        ],
        answer: 'She fixed her robot instead of giving up',
        explanation: 'The judges liked "her idea of fixing it instead of giving up."',
      },
    ],
  },

  /* ------------------------------- Class 4 ------------------------------ */
  {
    id: 'g4-water',
    grade: 4,
    title: 'Saving Water',
    text: 'Last month, the students of Class 4 noticed that a tap in the school yard was left running during lunch. Water flowed onto the ground and was wasted every day. The students made bright posters that said, "Save every drop." They also asked the school helper to check the tap at noon. Within a week, the tap was repaired and the ground stayed dry. Their teacher said that small habits, repeated every day, make a big difference.',
    questions: [
      {
        prompt: 'What problem did the students notice?',
        choices: [
          'A tap was left running during lunch',
          'The school yard was too small',
          'The posters were torn',
        ],
        answer: 'A tap was left running during lunch',
        explanation: 'The passage says a tap "was left running during lunch."',
      },
      {
        prompt: 'What did the students make to help?',
        choices: ['bright posters', 'a new tap', 'a small pond'],
        answer: 'bright posters',
        explanation: 'The passage says, "The students made bright posters."',
      },
      {
        prompt: 'What did the teacher say makes a big difference?',
        choices: [
          'small habits repeated every day',
          'buying new taps',
          'working only on Sundays',
        ],
        answer: 'small habits repeated every day',
        explanation: 'The teacher said that "small habits, repeated every day, make a big difference."',
      },
      {
        prompt: 'What is the main idea of the passage?',
        choices: [
          'Saving water needs care and daily habits',
          'Taps are easy to break',
          'Posters are fun to paint',
        ],
        answer: 'Saving water needs care and daily habits',
        explanation: 'The whole passage is about students saving water by fixing a leaking tap and building good habits.',
      },
    ],
  },
  {
    id: 'g4-market',
    grade: 4,
    title: 'A Morning at the Market',
    text: 'On Saturday, Kabir went to the vegetable market with his grandmother. The market was busy and colourful. Vendors called out the prices of fresh tomatoes, spinach and potatoes. Kabir\'s grandmother chose the vegetables carefully and paid with exact change. Kabir noticed that the tomato seller gave her a small discount because she had been buying from him for many years. On the way home, Kabir carried the heavy bag and felt glad to help.',
    questions: [
      {
        prompt: 'Who did Kabir go to the market with?',
        choices: ['his grandmother', 'his father', 'his friend'],
        answer: 'his grandmother',
        explanation: 'The first line says he went "with his grandmother."',
      },
      {
        prompt: 'Why did the tomato seller give a discount?',
        choices: [
          'She had bought from him for many years',
          'The tomatoes were old',
          'Kabir asked for it',
        ],
        answer: 'She had bought from him for many years',
        explanation: 'The passage says she had "been buying from him for many years."',
      },
      {
        prompt: 'How did Kabir help?',
        choices: ['He carried the heavy bag', 'He paid for the vegetables', 'He chose the tomatoes'],
        answer: 'He carried the heavy bag',
        explanation: 'The last line says, "Kabir carried the heavy bag."',
      },
      {
        prompt: 'Which word from the passage means "people who sell things"?',
        choices: ['vendors', 'customers', 'discounts'],
        answer: 'vendors',
        explanation: 'The passage says, "Vendors called out the prices of fresh vegetables."',
      },
    ],
  },
  {
    id: 'g4-library',
    grade: 4,
    title: 'The Library Card',
    text: 'Priya loved stories but did not have many books at home. One afternoon, her class visited the public library. The librarian explained that a library card let her borrow two books for two weeks. Priya picked a book about space and another about animals. She read a little every night and returned both books on time. The librarian smiled and said, "It is a pleasure when readers bring books back on time." Priya promised to visit again next week.',
    questions: [
      {
        prompt: 'How many books could Priya borrow with a library card?',
        choices: ['two', 'five', 'ten'],
        answer: 'two',
        explanation: 'The librarian explained a card lets her "borrow two books for two weeks."',
      },
      {
        prompt: 'What were Priya\'s books about?',
        choices: ['space and animals', 'cooking and sports', 'history and art'],
        answer: 'space and animals',
        explanation: 'The passage says she picked "a book about space and another about animals."',
      },
      {
        prompt: 'Why did the librarian smile?',
        choices: [
          'Priya returned the books on time',
          'Priya read them in one day',
          'Priya lost the books',
        ],
        answer: 'Priya returned the books on time',
        explanation: 'The librarian says it is a pleasure "when readers bring books back on time."',
      },
      {
        prompt: 'What is Priya\'s plan for next week?',
        choices: ['To visit the library again', 'To buy her own books', 'To return the card'],
        answer: 'To visit the library again',
        explanation: 'The last line says she "promised to visit again next week."',
      },
    ],
  },
  {
    id: 'g4-farm',
    grade: 4,
    title: 'The Clever Farmer',
    text: 'A farmer named Ramu grew rice in a small field. Birds often came and ate his ripe grains. Ramu thought of a clever plan. He made a scarecrow with an old shirt and a straw hat and put it in the middle of the field. At first the birds were afraid and stayed away. After a few days they saw the scarecrow did not move, so they came back. Ramu laughed and said, "Next time I will make it shake in the wind."',
    questions: [
      {
        prompt: 'What did the birds eat from Ramu\'s field?',
        choices: ['ripe grains of rice', 'fresh vegetables', 'sweet mangoes'],
        answer: 'ripe grains of rice',
        explanation: 'The passage says birds came and ate his "ripe grains."',
      },
      {
        prompt: 'What did Ramu make to keep the birds away?',
        choices: ['a scarecrow', 'a fence', 'a big drum'],
        answer: 'a scarecrow',
        explanation: 'The passage says he "made a scarecrow with an old shirt and a straw hat."',
      },
      {
        prompt: 'Why did the birds come back after a few days?',
        choices: [
          'They saw the scarecrow did not move',
          'The rice became sweeter',
          'Ramu gave them grain',
        ],
        answer: 'They saw the scarecrow did not move',
        explanation: 'The passage says the birds "saw the scarecrow did not move, so they came back."',
      },
      {
        prompt: 'What is Ramu\'s next plan?',
        choices: [
          'To make the scarecrow shake in the wind',
          'To sell the rice field',
          'To catch all the birds',
        ],
        answer: 'To make the scarecrow shake in the wind',
        explanation: 'Ramu says, "Next time I will make it shake in the wind."',
      },
    ],
  },

  /* ------------------------------- Class 5 ------------------------------ */
  {
    id: 'g5-bamboo',
    grade: 5,
    title: 'The Bamboo and the Oak',
    text: 'On a hillside stood a tall oak tree and a thin bamboo. The oak often made fun of the bamboo because it bent easily in the wind. "You are weak," the oak said. "Look at me. I never bend." The bamboo only smiled and kept growing. One night a terrible storm swept across the hill. The oak stood firm, but the wind was stronger than it had expected. With a loud crack, a large branch broke off. The bamboo bent low with the wind and stood up again after the storm. The wise old owl, watching from a hole, said, "Staying flexible can be stronger than staying stiff."',
    questions: [
      {
        prompt: 'Why did the oak make fun of the bamboo?',
        choices: [
          'Because the bamboo bent easily in the wind',
          'Because the bamboo grew too tall',
          'Because the bamboo had no leaves',
        ],
        answer: 'Because the bamboo bent easily in the wind',
        explanation: 'The passage says the oak laughed because the bamboo "bent easily in the wind."',
      },
      {
        prompt: 'What happened to the oak during the storm?',
        choices: [
          'A large branch broke off',
          'It fell down completely',
          'It bent down and stood up again',
        ],
        answer: 'A large branch broke off',
        explanation: 'The passage says, "With a loud crack, a large branch broke off."',
      },
      {
        prompt: 'What did the bamboo do in the storm?',
        choices: [
          'It bent low with the wind and stood up again',
          'It broke into pieces',
          'It hid behind the oak',
        ],
        answer: 'It bent low with the wind and stood up again',
        explanation: 'The passage says the bamboo "bent low with the wind and stood up again after the storm."',
      },
      {
        prompt: 'What is the lesson of the story?',
        choices: [
          'Being flexible can make you strong',
          'The tallest tree is always the strongest',
          'Storms never come to the hills',
        ],
        answer: 'Being flexible can make you strong',
        explanation: 'The owl says, "Staying flexible can be stronger than staying stiff."',
      },
    ],
  },
  {
    id: 'g5-ink',
    grade: 5,
    title: 'The Invention of Ink',
    text: 'Long ago, people wrote by pressing marks into soft clay or carving on stone. Both methods were slow and heavy. A scholar named Chen wanted something lighter. He mixed soot from a fire with water and a little plant gum. The mixture was dark, smooth and easy to spread with a brush. Chen tested it on thin strips of bark and found that the marks lasted for years. His simple idea spread from village to village, and soon books became easier to make. Today, the ink in our pens is a distant cousin of Chen\'s dark mixture.',
    questions: [
      {
        prompt: 'How did people write before ink was invented?',
        choices: [
          'They pressed marks into clay or carved on stone',
          'They used computers',
          'They spoke the words aloud',
        ],
        answer: 'They pressed marks into clay or carved on stone',
        explanation: 'The passage says people "wrote by pressing marks into soft clay or carving on stone."',
      },
      {
        prompt: 'What did Chen mix to make his ink?',
        choices: [
          'Soot, water and plant gum',
          'Clay, sand and oil',
          'Leaves, milk and sugar',
        ],
        answer: 'Soot, water and plant gum',
        explanation: 'The passage says he "mixed soot from a fire with water and a little plant gum."',
      },
      {
        prompt: 'Why was Chen\'s ink better than writing on stone?',
        choices: [
          'It was lighter and easier to use',
          'It was more colourful',
          'It never dried',
        ],
        answer: 'It was lighter and easier to use',
        explanation: 'Chen wanted something lighter, and his mixture was "dark, smooth and easy to spread."',
      },
      {
        prompt: 'What effect did Chen\'s idea have?',
        choices: [
          'Books became easier to make',
          'People stopped writing',
          'Clay became more expensive',
        ],
        answer: 'Books became easier to make',
        explanation: 'The passage says, "soon books became easier to make."',
      },
    ],
  },
  {
    id: 'g5-telescope',
    grade: 5,
    title: 'Looking at the Stars',
    text: 'As a boy, Galileo watched the night sky and asked questions that no one around him could answer. He heard about a new instrument called the telescope and decided to build one himself. It was a simple tube with two glass lenses, but it made distant objects look closer. When Galileo pointed it at the moon, he saw mountains and dark patches that people had never noticed before. Some people refused to believe him at first. Galileo kept observing and writing down what he saw. His careful notes helped others trust his discoveries and changed the way people looked at the sky.',
    questions: [
      {
        prompt: 'What did Galileo do as a boy?',
        choices: [
          'He watched the night sky and asked questions',
          'He sold telescopes in the market',
          'He wrote storybooks about the moon',
        ],
        answer: 'He watched the night sky and asked questions',
        explanation: 'The first line says he "watched the night sky and asked questions."',
      },
      {
        prompt: 'What did Galileo see on the moon?',
        choices: [
          'Mountains and dark patches',
          'Oceans and forests',
          'Tall towers and houses',
        ],
        answer: 'Mountains and dark patches',
        explanation: 'The passage says he "saw mountains and dark patches" on the moon.',
      },
      {
        prompt: 'Why did some people refuse to believe Galileo?',
        choices: [
          'They had never seen the moon through a telescope',
          'They did not like his telescope tube',
          'Galileo did not take notes',
        ],
        answer: 'They had never seen the moon through a telescope',
        explanation: 'The passage says people had "never noticed before," so some refused to believe him without seeing it.',
      },
      {
        prompt: 'How did Galileo help others trust his discoveries?',
        choices: [
          'He kept observing and writing careful notes',
          'He gave away telescopes for free',
          'He stopped looking at the sky',
        ],
        answer: 'He kept observing and writing careful notes',
        explanation: 'The passage says he "kept observing and writing down what he saw," and his notes helped others trust him.',
      },
    ],
  },
  {
    id: 'g5-rainwater',
    grade: 5,
    title: 'The Rainwater Tank',
    text: 'In the village of Bela, the wells used to dry up every summer. A young teacher, Shanta, suggested a simple idea: catch rainwater from the school roof before it ran away. The villagers built a tank beside the school and connected the roof with a pipe. During the first monsoon, the tank filled within two weeks. The water was clean enough for washing and watering plants, and it lasted through most of the dry season. Neighbouring families came to see how it worked. Within three years, ten more tanks stood across the village.',
    questions: [
      {
        prompt: 'What was the village\'s problem?',
        choices: [
          'The wells dried up every summer',
          'The school roof was broken',
          'There were too many tanks',
        ],
        answer: 'The wells dried up every summer',
        explanation: 'The first line says "the wells used to dry up every summer."',
      },
      {
        prompt: 'What was Shanta\'s idea?',
        choices: [
          'To catch rainwater from the school roof',
          'To dig one very deep well',
          'To buy water from another village',
        ],
        answer: 'To catch rainwater from the school roof',
        explanation: 'The passage says she suggested "catch rainwater from the school roof before it ran away."',
      },
      {
        prompt: 'How long did the tank take to fill in the first monsoon?',
        choices: ['two weeks', 'three years', 'ten days'],
        answer: 'two weeks',
        explanation: 'The passage says, "During the first monsoon, the tank filled within two weeks."',
      },
      {
        prompt: 'What happened within three years?',
        choices: [
          'Ten more tanks stood across the village',
          'The school closed down',
          'The wells became deeper',
        ],
        answer: 'Ten more tanks stood across the village',
        explanation: 'The last line says, "Within three years, ten more tanks stood across the village."',
      },
    ],
  },
];

export function passagesForGrade(grade: Grade): ReadingPassage[] {
  return READING_PASSAGES.filter((passage) => passage.grade === grade);
}

/**
 * Picks a new passage for the class. When `previousId` is given, that passage
 * is skipped so consecutive attempts always show a different passage.
 */
export function pickReadingPassage(grade: Grade, previousId?: string | null): ReadingPassage {
  const all = passagesForGrade(grade);
  const candidates =
    previousId && all.length > 1 ? all.filter((passage) => passage.id !== previousId) : all;
  const pool = candidates.length > 0 ? candidates : all;
  return pool[Math.floor(Math.random() * pool.length)];
}
