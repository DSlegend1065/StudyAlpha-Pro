import { Subject, StudyMaterial, SubFolder } from '../types';

export const INITIAL_SUBJECTS: Subject[] = [
  {
    id: 'physics',
    name: 'Physics',
    code: 'PHY-101',
    icon: 'Atom',
    color: 'from-amber-500 to-orange-600',
    description: 'Mechanics, Electromagnetism, Thermodynamics & Quantum Physics'
  },
  {
    id: 'chemistry',
    name: 'Chemistry',
    code: 'CHEM-101',
    icon: 'FlaskConical',
    color: 'from-emerald-500 to-teal-600',
    description: 'Organic Chemistry, Physical Chemistry & Inorganic Reactions'
  },
  {
    id: 'mathematics',
    name: 'Mathematics',
    code: 'MATH-101',
    icon: 'Calculator',
    color: 'from-cyan-500 to-blue-600',
    description: 'Calculus, Algebra, Coordinate Geometry & Trigonometry'
  },
  {
    id: 'biology',
    name: 'Biology',
    code: 'BIO-101',
    icon: 'Dna',
    color: 'from-rose-500 to-pink-600',
    description: 'Cellular Biology, Human Physiology & Genetics'
  }
];

export const SUB_FOLDERS: SubFolder[] = [
  {
    id: 'acp',
    name: 'ACP (Active Concept Practice)',
    description: 'Key concepts, quick formula revision sheets & mindmaps',
    icon: 'Zap'
  },
  {
    id: 'module',
    name: 'Module Notes',
    description: 'Comprehensive chapter notes, diagrams & solved examples',
    icon: 'BookOpen'
  },
  {
    id: 'formula',
    name: 'Formula & Sheet Guide',
    description: 'Quick memory formula sheets & high-yield summary charts',
    icon: 'FileSpreadsheet'
  },
  {
    id: 'pyq',
    name: 'PYQs & Test Papers',
    description: 'Past year exam questions with step-by-step solutions',
    icon: 'HelpCircle'
  },
  {
    id: 'lectures',
    name: 'Video Lectures',
    description: 'Curated video lectures and animated topic tutorials',
    icon: 'Video'
  }
];

export const DEFAULT_MATERIALS: StudyMaterial[] = [
  // Physics ACP
  {
    id: 'phy-acp-1',
    title: 'Kinematics & Motion in 2D - Quick Mindmap Notes',
    gdriveUrl: 'https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs/view',
    type: 'pdf',
    subjectId: 'physics',
    subFolderId: 'acp',
    orderIndex: 1,
    createdAt: '2026-03-01T10:00:00Z',
    size: '2.4 MB',
    description: 'Complete formulas for projectile motion, relative velocity and circular motion.'
  },
  {
    id: 'phy-acp-2',
    title: 'Laws of Motion & Friction - ACP Revision Sheet',
    gdriveUrl: 'https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs/view',
    type: 'pdf',
    subjectId: 'physics',
    subFolderId: 'acp',
    orderIndex: 2,
    createdAt: '2026-03-02T11:00:00Z',
    size: '1.8 MB',
    description: 'Free body diagrams, static vs kinetic friction, inclined planes.'
  },
  // Physics Module
  {
    id: 'phy-mod-1',
    title: 'Work, Energy & Power - Full Module Notes',
    gdriveUrl: 'https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs/view',
    type: 'pdf',
    subjectId: 'physics',
    subFolderId: 'module',
    orderIndex: 1,
    createdAt: '2026-03-03T12:00:00Z',
    size: '5.1 MB',
    description: 'Detailed derivations of Work-Energy Theorem, Conservative forces, collisions.'
  },
  {
    id: 'phy-mod-2',
    title: 'Electrostatics & Electric Potential - Module Chapter 1',
    gdriveUrl: 'https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs/view',
    type: 'pdf',
    subjectId: 'physics',
    subFolderId: 'module',
    orderIndex: 2,
    createdAt: '2026-03-04T14:00:00Z',
    size: '4.6 MB',
    description: 'Coulomb law, Electric field lines, Gauss law applications & Capacitance.'
  },
  // Chemistry
  {
    id: 'chem-mod-1',
    title: 'Chemical Bonding & Molecular Structure',
    gdriveUrl: 'https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs/view',
    type: 'pdf',
    subjectId: 'chemistry',
    subFolderId: 'module',
    orderIndex: 1,
    createdAt: '2026-03-05T09:00:00Z',
    size: '3.9 MB',
    description: 'VSEPR theory, Hybridization, Molecular Orbital Diagrams & Hydrogen bonding.'
  },
  {
    id: 'chem-acp-1',
    title: 'Periodic Table & Periodic Properties - ACP Sheet',
    gdriveUrl: 'https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs/view',
    type: 'pdf',
    subjectId: 'chemistry',
    subFolderId: 'acp',
    orderIndex: 1,
    createdAt: '2026-03-06T15:00:00Z',
    size: '2.1 MB',
    description: 'Atomic radii, Ionization enthalpy, Electronegativity trends chart.'
  },
  // Math
  {
    id: 'math-mod-1',
    title: 'Differential Calculus & Limits - Class Handout',
    gdriveUrl: 'https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs/view',
    type: 'pdf',
    subjectId: 'mathematics',
    subFolderId: 'module',
    orderIndex: 1,
    createdAt: '2026-03-07T16:00:00Z',
    size: '3.2 MB',
    description: 'L\'Hopital rule, Continuity, Differentiability, Chain rule tricks.'
  },
  // Lectures
  {
    id: 'phy-lec-1',
    title: 'Rotational Motion - System of Particles & Rigid Body',
    gdriveUrl: 'https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs/view',
    type: 'video',
    subjectId: 'physics',
    subFolderId: 'lectures',
    orderIndex: 1,
    createdAt: '2026-03-08T10:00:00Z',
    size: 'HD Video',
    description: 'Video lecture breakdown of Moment of Inertia, Torque & Angular Momentum.'
  }
];
