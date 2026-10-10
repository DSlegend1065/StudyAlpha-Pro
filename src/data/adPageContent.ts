export interface ContentChapter {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  readTime: string;
  imageUrl: string;
  imageCaption: string;
  paragraphs: string[];
  keyHighlights: string[];
  formulaBox?: {
    title: string;
    formulas: { name: string; formula: string; note: string }[];
  };
}

export const AD_PAGE_CHAPTERS: ContentChapter[] = [
  {
    id: 'ch-1',
    title: 'Chapter 1: The Harsh Board Exam Truth & Real Class 10 Trash Talks',
    subtitle: 'Why 90% of Students Panic in Board Exams & How Study Alpha Pro Crushes the Paper',
    category: 'BOARD EXAM REALITY & MOTIVATION',
    readTime: '8 Min Read',
    imageUrl: 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&w=1200&q=80',
    imageCaption: 'Class 10th Board Exam hall strategy: Speed, accuracy, and paper presentation.',
    keyHighlights: [
      'Stop blindly highlighting NCERT — active recall beats 10 hours of passive reading!',
      'CBSE paper checkers spend under 3 minutes per answer sheet. Structure and neatness dictate your marks!',
      'Formula derivation errors lose 15+ marks in Physics & Math. Master the step-by-step presentation format.'
    ],
    paragraphs: [
      'Let us speak plain facts without any sugarcoating. Every single year, millions of Class 10th students across India walk into the board examination hall with high hopes, only to be crushed by simple silly mistakes, poor time management, and examination anxiety. You hear your teachers and relatives chanting "Class 10 is the foundation of your career!" every day until your mind feels exhausted. But nobody actually teaches you how to study smartly.',
      'Most students fall into the fatal trap of passive reading. They open their Science or Social Science textbook, sit with a neon highlighter, and color 80% of the page yellow while thinking they are absorbing information. This is a massive illusion! Reading a page three times gives your brain "familiarity", not "recall". When you face a trick question in the exam hall, familiarity crumbles into confusion.',
      'Topper secret number one: The 3-Pass Method for NCERT. Pass 1 is a rapid 15-minute skim to understand the big picture. Pass 2 is focused reading where you write down short bullet-point summaries in your own words without looking at the book. Pass 3 is attempting previous year questions (PYQs) immediately. If you cannot solve a PYQ, only then do you re-read the specific paragraph.',
      'Let us talk about paper presentation. Did you know that an evaluator marks over 100 answer scripts every single day? They are tired, under pressure, and looking for clarity. If your paper is a cluttered wall of unorganized text with scribbles everywhere, the evaluator will penalize you subconsciously. Always double-line margin your pages, underline key scientific terms with a pencil, draw diagrams using a sharp HB pencil, and leave two blank lines between answers.',
      'Do not compare your preparation speed with your classmates in WhatsApp groups or coaching centers. Half of the people bragging about finishing the syllabus 5 times cannot even define Snell’s Law or state Ohm’s Law correctly with proper S.I. units! Focus entirely on your daily target, complete your revision cycles, and let your board result speak for itself.'
    ],
    formulaBox: {
      title: '⚡ Essential Board Exam Rulebook',
      formulas: [
        { name: 'Active Recall Rule', formula: 'Study Time = 30% Reading + 70% Self-Testing', note: 'Never read without testing yourself immediately after.' },
        { name: 'CBSE Marking Strategy', formula: 'Step Marks = Correct Formula + Substitution + Final Value with Units', note: 'Writing correct S.I. units guarantees step marks.' },
        { name: 'Time Allocation Formula', formula: '1 Mark = 1.5 Minutes Max in Exam Hall', note: 'Do not spend 10 minutes on a 2-mark MCQs question.' }
      ]
    }
  },
  {
    id: 'ch-2',
    title: 'Chapter 2: Physics Mastery — Electricity, Magnetism & Optics Hacks',
    subtitle: 'Mastering Numerical Shortcuts, Circuit Diagrams & Ray Diagram Hacks',
    category: 'CLASS 10 SCIENCE - PHYSICS',
    readTime: '12 Min Read',
    imageUrl: 'https://images.unsplash.com/photo-1635070041078-e363dbe005cb?auto=format&fit=crop&w=1200&q=80',
    imageCaption: 'Ray diagrams and circuit analysis require precision and clear vector notation.',
    keyHighlights: [
      'Ohm’s Law V = IR is guaranteed in 3-mark & 5-mark circuit numericals.',
      'Mirror Formula vs Lens Formula sign conventions: New Cartesian Sign Convention decoded.',
      'Fleming’s Left-Hand Rule vs Right-Hand Rule: Never confuse Motor vs Generator principles.'
    ],
    paragraphs: [
      'Physics in Class 10 Science is where students either score full 100% marks or lose valuable rank. The syllabus focuses heavily on Electricity, Magnetic Effects of Electric Current, Light (Reflection & Refraction), and The Human Eye. The secret to scoring full marks in Physics lies in mastering the sign conventions and practicing ray diagrams with proper arrowheads.',
      'In Electricity, the most common trap is calculating equivalent resistance in combination circuits. When resistors are connected in series, the total resistance R_s = R_1 + R_2 + R_3. In parallel combination, 1/R_p = 1/R_1 + 1/R_2 + 1/R_3. Always remember to take the reciprocal at the final step when calculating R_p! 40% of students calculate 1/R_p = 5/12 and write R_p = 5/12 instead of 12/5 = 2.4 Ohms. Avoid this foolish mistake.',
      'Joule’s Law of Heating states that H = I^2 R t. This derivation is asked frequently in 3-mark theory questions. Remember that electric power P = VI = I^2 R = V^2 / R. When comparing bulbs in series vs parallel, power dissipation varies inversely with resistance in parallel and directly with resistance in series.',
      'Moving to Light — Reflection and Refraction: Mirror formula is 1/f = 1/v + 1/u, whereas Lens formula is 1/f = 1/v - 1/u. Note the minus sign in the lens formula! For magnification, Mirror m = -v/u, while Lens m = +v/u. Notice how the minus sign swaps between formula and magnification! Memorize this pattern: Mirror gets + in formula and - in magnification; Lens gets - in formula and + in magnification.',
      'When drawing Ray Diagrams for concave mirrors and convex lenses, always mark the principal axis, focus (F), center of curvature (C or 2F), and optical center (O). Every light ray must have directional arrowheads! Ray diagrams drawn without arrowheads receive ZERO marks in CBSE board evaluation guidelines.'
    ],
    formulaBox: {
      title: '🔬 Class 10 Physics Master Formula Sheet',
      formulas: [
        { name: 'Ohm’s Law & Resistance', formula: 'V = I × R | R = ρ × (L / A)', note: 'ρ is resistivity, measured in Ohm-meters (Ω·m).' },
        { name: 'Mirror Formula & Magnification', formula: '1/f = 1/v + 1/u | m = -v/u = h_i / h_o', note: 'Real images have negative v and negative magnification.' },
        { name: 'Lens Formula & Power', formula: '1/f = 1/v - 1/u | P = 1 / f(in meters)', note: 'Power of Convex Lens is positive (+D), Concave is negative (-D).' }
      ]
    }
  },
  {
    id: 'ch-3',
    title: 'Chapter 3: Chemistry Formula Secrets & Chemical Reaction Hacks',
    subtitle: 'Balancing Equations, Acid-Base Indicators & Carbon Compounds Decoded',
    category: 'CLASS 10 SCIENCE - CHEMISTRY',
    readTime: '10 Min Read',
    imageUrl: 'https://images.unsplash.com/photo-1532094349884-543bc11b234d?auto=format&fit=crop&w=1200&q=80',
    imageCaption: 'Chemical reaction observations: Color changes, gas evolution, and precipitate formation.',
    keyHighlights: [
      'Chemical Reactions & Equations: Always mention physical states (s, l, g, aq) in balanced equations.',
      'Plaster of Paris (CaSO4·1/2H2O) to Gypsum reaction is a top repeated board question.',
      'Isomerism & Homologous Series in Carbon & its Compounds: C_n H_{2n+2}, C_n H_{2n}, C_n H_{2n-2}.'
    ],
    paragraphs: [
      'Chemistry is the highest scoring section in Science if you understand the underlying concepts rather than trying to memorize formulas blindly. Board exams focus on observation-based questions: "What happens when iron nails are placed in copper sulfate solution?" or "Identify the gas evolved with a pop sound when zinc reacts with dilute sulfuric acid."',
      'In Chapter 1 (Chemical Reactions & Equations), practice the hit-and-trial method for balancing chemical equations. Remember that mass can neither be created nor destroyed in a chemical reaction according to the Law of Conservation of Mass. Always balance atoms of metals first, followed by non-metals, hydrogen, and oxygen. Include state symbols like (s) for solid, (l) for liquid, (g) for gas, and (aq) for aqueous solution.',
      'In Chapter 2 (Acids, Bases, and Salts), pay special attention to the pH scale. Neutral solutions have pH = 7, acidic solutions have pH < 7, and basic solutions have pH > 7. Learn the commercial production and uses of Bleaching Powder (CaOCl2), Baking Soda (NaHCO3), Washing Soda (Na2CO3·10H2O), and Plaster of Paris (CaSO4·1/2H2O). When Plaster of Paris is mixed with water, it sets into a hard solid mass called Gypsum (CaSO4·2H2O).',
      'In Chapter 3 (Metals & Non-Metals), focus on the Reactivity Series (K > Na > Ca > Mg > Al > Zn > Fe > Pb > [H] > Cu > Hg > Ag > Au). Metals above hydrogen in the series liberate hydrogen gas when reacted with dilute acids. Highly reactive metals like Sodium and Potassium are stored under kerosene oil to prevent accidental combustion with moisture and air.',
      'In Chapter 4 (Carbon and its Compounds), master covalent bonding, electron dot structures of Methane (CH4), Ethane (C2H6), Water (H2O), Ammonia (NH3), and Carbon Dioxide (CO2). Learn the functional groups: Alcohol (-OH), Aldehyde (-CHO), Ketone (>C=O), and Carboxylic Acid (-COOH). Saponification reaction (formation of soap) and Esterification reaction are essential 5-mark board exam long questions.'
    ],
    formulaBox: {
      title: '🧪 Important Class 10 Chemistry Equations',
      formulas: [
        { name: 'Displacement Reaction', formula: 'Fe(s) + CuSO4(aq) → FeSO4(aq) + Cu(s)', note: 'Blue copper sulfate turns pale green iron sulfate.' },
        { name: 'Chlor-Alkali Process', formula: '2NaCl(aq) + 2H2O(l) → 2NaOH(aq) + Cl2(g) + H2(g)', note: 'Produces caustic soda, chlorine, and hydrogen gas.' },
        { name: 'Esterification Reaction', formula: 'CH3COOH + C2H5OH —(H2SO4)→ CH3COOC2H5 + H2O', note: 'Produces sweet-smelling Ethyl Ethanoate ester.' }
      ]
    }
  },
  {
    id: 'ch-4',
    title: 'Chapter 4: Mathematics 100/100 Blueprint & Proof Tricks',
    subtitle: 'Conquering Trigonometric Identities, Theorems & Mensuration Calculations',
    category: 'CLASS 10 MATHEMATICS',
    readTime: '15 Min Read',
    imageUrl: 'https://images.unsplash.com/photo-1509228468518-180dd4864904?auto=format&fit=crop&w=1200&q=80',
    imageCaption: 'Mathematical proof and geometric constructions require clean step-by-step logic.',
    keyHighlights: [
      'Trigonometry Identities: sin²θ + cos²θ = 1 | 1 + tan²θ = sec²θ | 1 + cot²θ = cosec²θ.',
      'Circles Theorem 10.2: Tangents drawn from an external point to a circle are equal in length.',
      'Surface Areas & Volumes: Avoid calculation errors by taking common terms (like π or r) outside brackets first.'
    ],
    paragraphs: [
      'Mathematics is a subject where getting 100 out of 100 is completely realistic if you maintain step neatness, clear rough work margins, and avoid calculation blunders. The Class 10th CBSE Mathematics paper consists of 5 sections: Section A (MCQs), Section B (2-mark short questions), Section C (3-mark questions), Section D (5-mark long questions), and Section E (Case-Based Questions).',
      'Let us start with Real Numbers and Polynomials. Always state Fundamental Theorem of Arithmetic clearly: "Every composite number can be uniquely expressed as a product of primes." For any two positive integers a and b, LCM(a, b) × HCF(a, b) = a × b. In Polynomials, for a quadratic polynomial ax² + bx + c = 0, sum of roots α + β = -b/a, and product of roots α × β = c/a.',
      'In Pair of Linear Equations in Two Variables, memorize the conditions for consistency: Unique solution (a1/a2 ≠ b1/b2 - Intersecting lines), Infinitely many solutions (a1/a2 = b1/b2 = c1/c2 - Coincident lines), No solution (a1/a2 = b1/b2 ≠ c1/c2 - Parallel lines). Questions testing consistency appear every single year in MCQs.',
      'In Trigonometry, never panic when solving identity proofs. Convert all secant, cosecant, tangent, and cotangent terms into sine and cosine terms first! For example, tan θ = sin θ / cos θ and sec θ = 1 / cos θ. Take LCM, simplify terms, and apply sin²θ + cos²θ = 1. Always write LHS = RHS at the end of the proof.',
      'In Triangles and Circles, practice the basic proportionality theorem (Thales Theorem) and tangent properties. The tangent at any point of a circle is perpendicular to the radius through the point of contact. In Surface Areas and Volumes, when calculating total surface area of combined solids (like a cone mounted on a hemisphere), do not calculate individual values separately with decimals! Combine expressions like TSA = π r l + 2 π r² = π r (l + 2r) and substitute values at the very last step. This saves 10 minutes of calculation time!'
    ],
    formulaBox: {
      title: '📐 Class 10 Mathematics Rapid Formula Guide',
      formulas: [
        { name: 'Quadratic Formula', formula: 'x = [-b ± √(b² - 4ac)] / (2a)', note: 'Discriminant D = b² - 4ac determines nature of roots.' },
        { name: 'Coordinate Geometry Distance', formula: 'd = √[(x₂ - x₁)² + (y₂ - y₁)²]', note: 'Section formula: x = (m1 x2 + m2 x1) / (m1 + m2).' },
        { name: 'Statistics Median Formula', formula: 'Median = L + [ (n/2 - CF) / f ] × h', note: 'Always construct cumulative frequency table correctly.' }
      ]
    }
  },
  {
    id: 'ch-5',
    title: 'Chapter 5: Biology Diagram Hacks & High-Yield Life Processes',
    subtitle: 'Nervous System, Human Heart, Nephron & Reproductive System Diagrams',
    category: 'CLASS 10 SCIENCE - BIOLOGY',
    readTime: '11 Min Read',
    imageUrl: 'https://images.unsplash.com/photo-1530026405186-ed1f139313f8?auto=format&fit=crop&w=1200&q=80',
    imageCaption: 'Biological diagrams demand accurate anatomical labels and structured descriptions.',
    keyHighlights: [
      'Life Processes: Double circulation in human heart & step-by-step filtration in Nephron.',
      'Control & Coordination: Reflex arc diagram & Plant hormones (Auxins, Gibberellins, Cytokinins, Abscisic Acid).',
      'Heredity & Evolution: Mendel’s Monohybrid (3:1 ratio) & Dihybrid (9:3:3:1 ratio) cross Punnett squares.'
    ],
    paragraphs: [
      'Biology accounts for nearly one-third of the total marks in Science. Unlike Physics where numericals dominate, Biology is driven by diagrams, flowcharts, structural descriptions, and biological pathways. The key to scoring 100% in Biology is drawing neat, well-labeled diagrams with straight-line labels on the right-hand side.',
      'In Chapter 5 (Life Processes), master the Human Digestive System, Human Respiratory System, Human Heart (Circulation), and Excretory System (Nephron). In the Human Heart, trace the blood flow: Deoxygenated blood from body -> Vena Cava -> Right Atrium -> Right Ventricle -> Pulmonary Artery -> Lungs (Oxygenation) -> Pulmonary Veins -> Left Atrium -> Left Ventricle -> Aorta -> Body. This sequence is a favorite 5-mark board exam question.',
      'In Excretion, explain the filtration unit called Nephron. Glomerulus filters blood under high pressure. Useful substances like glucose, amino acids, salts, and major water are selectively reabsorbed in the tubular part of the nephron. Nitrogenous waste like urea is excreted as urine.',
      'In Control & Coordination, draw the Reflex Arc: Receptor (Sense Organ) -> Sensory Neuron -> Spinal Cord (Relay Neuron) -> Motor Neuron -> Effector (Muscle/Gland). Learn plant tropisms: Phototropism (response to light), Geotropism (response to gravity), Hydrotropism (response to water), and Chemotropism (growth of pollen tube towards ovule). Remember that Auxins promote cell elongation, Cytokinins promote cell division, Gibberellins promote stem growth, and Abscisic Acid inhibits growth and causes wilting of leaves.',
      'In Heredity, practice Gregor Mendel’s experiments on garden pea plants (Pisum sativum). The Monohybrid cross yields a phenotypic ratio of 3:1 (Tall : Dwarf) and genotypic ratio of 1:2:1 (TT : Tt : tt) in the F2 generation. The Dihybrid cross yields a phenotypic ratio of 9:3:3:1. Sex determination in humans depends entirely on whether the sperm carries an X or Y chromosome (XX is female, XY is male).'
    ],
    formulaBox: {
      title: '🧬 Biology Key Pathways Summary',
      formulas: [
        { name: 'Photosynthesis Equation', formula: '6CO2 + 12H2O —(Sunlight/Chlorophyll)→ C6H12O6 + 6O2 + 6H2O', note: 'Light energy is converted into chemical energy.' },
        { name: 'Respiration Glucose Breakdown', formula: 'Glucose → Pyruvate (In Cytoplasm) → CO2 + H2O + Energy (In Mitochondria)', note: 'Anaerobic respiration in muscle produces Lactic acid.' },
        { name: 'Mendelian Ratio Rule', formula: 'Monohybrid Phenotypic 3:1 | Dihybrid Phenotypic 9:3:3:1', note: 'Always construct a clear Punnett square in answer sheets.' }
      ]
    }
  },
  {
    id: 'ch-6',
    title: 'Chapter 6: The 14-Day Emergency Topper Timetable & Exam Strategy',
    subtitle: 'Daily Hour-by-Hour Routine, Sleep Cycle & Paper Attempt Order',
    category: 'EXAM TIME MANAGEMENT',
    readTime: '9 Min Read',
    imageUrl: 'https://images.unsplash.com/photo-1506784983877-45594efa4cbe?auto=format&fit=crop&w=1200&q=80',
    imageCaption: 'Consistency in revision schedules guarantees confidence in board exams.',
    keyHighlights: [
      'The 50-10 Pomodoro Study Cycle: 50 minutes intense focus followed by 10 minutes screen-free break.',
      'First 15 Minutes Reading Time Trick: Mark Section D & C choices without touching your pen.',
      'Emergency Revision Strategy: Prioritize Sample Papers & PYQs over opening new thick reference books.'
    ],
    paragraphs: [
      'Time management during the final weeks leading up to board exams separates ordinary performers from top percentile rankers. If you have only 14 days left before your board exams, do not panic! Panicking burns nervous energy without producing any academic output. Follow the Study Alpha Pro Emergency Topper Routine.',
      'Daily Hour-by-Hour Routine: Wake up at 6:00 AM. 6:30 AM to 8:30 AM is Block 1 (High Priority Memory Subject: Biology or Social Science). Early morning is when your memory consolidation is at its peak. 9:00 AM to 12:00 PM is Block 2 (Problem Solving: Mathematics or Physics Numericals). 1:00 PM to 2:00 PM is lunch and rest. 2:30 PM to 5:00 PM is Block 3 (Sample Paper Solving under strict 3-hour timer). 6:00 PM to 8:00 PM is Block 4 (Error Analysis of solved sample paper). 9:00 PM to 10:30 PM is Block 5 (Rapid Formula & Flashcard Revision). Sleep by 11:00 PM sharp — 7 hours of undisturbed sleep is non-negotiable for brain functioning.',
      'How to utilize the 15-Minute Reading Time in Board Exam: When the invigilator hands you the question paper at 10:15 AM, you are not allowed to write on the answer booklet until 10:30 AM. Use these 15 minutes strategically! First, read Section D (5-mark long questions) and Section E (Case-based questions). Select which internal choices you will answer. Second, quickly solve 5 to 8 MCQs mentally in your head so you can write them down in under 2 minutes as soon as the writing clock starts.',
      'Order of Attempting the Question Paper: There are two proven strategies. Strategy A (Recommended): Start with Section D (5-mark questions) while your brain is fresh and energetic, then move to Section C (3 marks), Section B (2 marks), Section E (Case studies), and finish with Section A (MCQs). Strategy B: Start in chronological order Section A to E. Whichever strategy you choose, ensure you leave 15 minutes at the end for paper re-checking.',
      'What to check in the final 15 minutes: Check question numbers! Ensure your answer label matches the question paper number exactly. Verify that S.I. units are written for all Physics & Math numerical answers. Check if diagrams are labeled properly. Tie extra answer sheets securely with twine.'
    ],
    formulaBox: {
      title: '⏱️ Final Countdown Exam Rulebook',
      formulas: [
        { name: '15-Min Reading Utilization', formula: '100% Reading = Choose Choices + Mental Solution of MCQs', note: 'Never waste reading time staring blankly at the clock.' },
        { name: 'Buffer Time Allocation', formula: 'Total Exam Time = 2 Hours 45 Mins Writing + 15 Mins Verification', note: 'Always finish writing before the 2h 45m mark.' },
        { name: 'Sleep Optimization', formula: 'Sleep Duration = 7 Hours Sleep Before Exam Day', note: 'Pulling an all-nighter before exam day causes memory block.' }
      ]
    }
  },
  {
    id: 'ch-7',
    title: 'Chapter 7: Study Alpha Pro VIP Blueprint & Final Motivation',
    subtitle: 'Crushing Fear, Building Iron Discipline & Unlocking Your Potential',
    category: 'STUDY ALPHA PRO MANIFESTO',
    readTime: '7 Min Read',
    imageUrl: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?auto=format&fit=crop&w=1200&q=80',
    imageCaption: 'Study Alpha Pro community empowers every Class 10th aspirant to achieve greatness.',
    keyHighlights: [
      'Discipline beats motivation every single day of the week.',
      'Your board exam marks do not define your human worth, but your effort defines your character.',
      'Unlock full Study Alpha Pro VIP access for uninterrupted lectures, PDFs, and 24/7 doubts support.'
    ],
    paragraphs: [
      'You have made it to the final chapter of this master study stream! If you are reading these words while watching your 4-minute ad key generation timer progress, realize something important: You have the patience, the focus, and the determination required to achieve extraordinary results in life.',
      'Motivation is like a spark — it gets you started, but discipline is the fuel that keeps you running for months. On days when you feel tired, when you do not feel like opening your notebook, when social media apps try to steal your attention — that is the exact moment when winners step forward. Push through the friction for just 10 minutes, and momentum will take over.',
      'Study Alpha Pro was built with a single mission: To provide world-class, premium, zero-cost education resources to every Class 10th student across the country. Whether it is handwritten NCERT notes, formula sheet passes, daily quiz practice, or chapter-wise video lectures, we stand with you every step of the way until your final board exam paper is turned in.',
      'Remember: Fear is simply misplaced energy. Instead of worrying "What if I forget during the exam?", channel that energy into solving one more PYQ, revising one more formula, or re-drawing one more diagram. Believe in your preparation, trust the hard work you have put in, and step into the examination room with absolute confidence.',
      'Your 69-Hour Free Access Key Pass will unlock full access to all lectures, downloads, and premium student tools in Study Alpha Pro. Keep learning, keep pushing forward, and make yourself and your family proud!'
    ],
    formulaBox: {
      title: '🌟 Study Alpha Pro Core Creed',
      formulas: [
        { name: 'Discipline Formula', formula: 'Success = Daily Small Habits × Unwavering Consistency', note: '1% improvement every day leads to massive transformation.' },
        { name: 'Mindset Rule', formula: 'Focus on Effort > Focus on Outcome', note: 'Control the process, and the result will follow automatically.' },
        { name: 'Community Support', formula: 'Study Alpha Pro Telegram & VIP Pass = Always Free & Accessible', note: 'Join 15,000+ top students crushing board preparation.' }
      ]
    }
  }
];
