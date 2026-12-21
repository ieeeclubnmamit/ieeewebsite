import React, { Suspense, lazy, useState, useEffect, useRef, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  X,
  Award,
  ArrowRight,
  Building2,
  BookOpen,
} from 'lucide-react';
import { FaLinkedin, FaGithub } from 'react-icons/fa';
import { SiGmail } from 'react-icons/si';
import { prefersReducedMotion } from '../lib/motion';

const TeamMemberModal = lazy(() => import('../components/TeamMemberModal'));


// Vite eager asset glob resolver for team profile pictures
const localImages = import.meta.glob('/src/imgs/*.{jpg,jpeg,png,webp,HEIC,JPG,PNG,jpeg,JPEG}', { eager: true, import: 'default' });

const getMemberImage = (imgPath) => {
  if (!imgPath) return 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=600&q=80';
  if (imgPath.startsWith('http://') || imgPath.startsWith('https://')) return imgPath;

  const normalized = imgPath.startsWith('/') ? imgPath : `/${imgPath}`;
  if (localImages[normalized]) return localImages[normalized];

  const fileName = normalized.split('/').pop().toLowerCase();
  for (const path in localImages) {
    if (path.toLowerCase().endsWith(fileName)) {
      return localImages[path];
    }
  }

  // Fallback match by base name without extension
  const stem = fileName.substring(0, fileName.lastIndexOf('.')).trim();
  if (stem) {
    for (const path in localImages) {
      const pathFileName = path.split('/').pop().toLowerCase();
      const pathStem = pathFileName.substring(0, pathFileName.lastIndexOf('.')).trim();
      if (pathStem === stem) {
        return localImages[path];
      }
    }
  }
  return imgPath;
};

// ============================================================================
// ROLE-BASED COLOR THEMING (Flat & Simple)
// ============================================================================
const DEPARTMENT_THEMES = {
  leadership: {
    activeBorder: 'border-red-600 dark:border-red-500',
    roleText: 'text-red-600 dark:text-red-400',
  },
  secretariat: {
    activeBorder: 'border-purple-600 dark:border-purple-500',
    roleText: 'text-purple-600 dark:text-purple-400',
  },
  technical: {
    activeBorder: 'border-[#0090FF] dark:border-[#5db4e8]',
    roleText: 'text-[#0090FF] dark:text-[#5db4e8]',
  },
  finance: {
    activeBorder: 'border-orange-500 dark:border-orange-400',
    roleText: 'text-orange-600 dark:text-orange-400',
  },
  events: {
    activeBorder: 'border-yellow-400 dark:border-yellow-400',
    roleText: 'text-yellow-500 dark:text-yellow-400',
  },
  design: {
    activeBorder: 'border-pink-600 dark:border-pink-500',
    roleText: 'text-pink-600 dark:text-pink-400',
  },
  content: {
    activeBorder: 'border-teal-600 dark:border-teal-500',
    roleText: 'text-teal-600 dark:text-teal-400',
  },
  marketing: {
    activeBorder: 'border-emerald-600 dark:border-emerald-500',
    roleText: 'text-emerald-600 dark:text-emerald-400',
  },
};

const getDepartmentTheme = (role) => {
  const r = (role || '').toLowerCase().trim();
  if (r.includes('president')) return DEPARTMENT_THEMES.leadership;
  if (r.includes('secretary')) return DEPARTMENT_THEMES.secretariat;
  if (r.includes('tech') || r.includes('coding') || r.includes('hardware')) return DEPARTMENT_THEMES.technical;
  if (r.includes('treasur') || r.includes('tressur') || r.includes('finance')) return DEPARTMENT_THEMES.finance;
  if (r.includes('event') || r.includes('logistics')) return DEPARTMENT_THEMES.events;
  if (r.includes('design') || r.includes('creative')) return DEPARTMENT_THEMES.design;
  if (r.includes('content') || r.includes('editorial')) return DEPARTMENT_THEMES.content;
  if (r.includes('market') || r.includes('sponsor') || r.includes('outreach')) return DEPARTMENT_THEMES.marketing;
  return DEPARTMENT_THEMES.technical;
};

const isCoreMember = (role = '') => {
  const r = (role || '').toLowerCase().trim();
  return (
    r.includes('president') ||
    r.includes('secretary') ||
    r.includes('treasur') ||
    r.includes('tressur') ||
    r.includes('office bearer')
  );
};

const DEPARTMENT_ABBREVIATIONS = {
  'information science and engineering': 'ISE',
  'information science & engineering': 'ISE',
  'information science engineering': 'ISE',
  'information science': 'ISE',
  'information science and technology': 'ISE',
  'ise': 'ISE',
  'computer science and engineering': 'CSE',
  'computer science & engineering': 'CSE',
  'computer science engineering': 'CSE',
  'computer science': 'CSE',
  'cse': 'CSE',
  'computer and communication engineering': 'CCE',
  'computer & communication engineering': 'CCE',
  'cce': 'CCE',
  'electronics and communication engineering': 'ECE',
  'electronics & communication engineering': 'ECE',
  'electronics and communication': 'ECE',
  'ece': 'ECE',
  'electrical and electronics engineering': 'EEE',
  'electrical & electronics engineering': 'EEE',
  'eee': 'EEE',
  'mechanical engineering': 'ME',
  'me': 'ME',
  'civil engineering': 'CE',
  'ce': 'CE',
  'artificial intelligence and machine learning': 'AIML',
  'artificial intelligence & machine learning': 'AIML',
  'aiml': 'AIML',
  'artificial intelligence and data science': 'AIDS',
  'artificial intelligence & data science': 'AIDS',
  'aids': 'AIDS',
};

const formatDeptYear = (rawDept = '', rawYear = '') => {
  let dept = (rawDept || '').trim();
  let year = (rawYear || '').trim();

  // If department and year are stored together in one string (e.g. "ISE - 3RD")
  if (!year && dept.includes('-')) {
    const parts = dept.split('-');
    dept = parts[0].trim();
    year = parts.slice(1).join('-').trim();
  }

  // Abbreviate department if in predefined list, otherwise keep unchanged
  const cleanKey = dept.toLowerCase().replace(/&/g, 'and').replace(/\s+/g, ' ').trim();
  const formattedDept = DEPARTMENT_ABBREVIATIONS[cleanKey] || dept;

  // Format year (1 -> 1ST, 2 -> 2ND, 3 -> 3RD, 4 -> 4TH, handles "Third Year", etc.)
  let formattedYear = '';
  if (year) {
    const y = year.toLowerCase();
    if (y.includes('1') || y.includes('first')) formattedYear = '1ST';
    else if (y.includes('2') || y.includes('second')) formattedYear = '2ND';
    else if (y.includes('3') || y.includes('third')) formattedYear = '3RD';
    else if (y.includes('4') || y.includes('fourth') || y.includes('final')) formattedYear = '4TH';
    else formattedYear = year.toUpperCase();
  }

  if (formattedDept && formattedYear) {
    return `${formattedDept} - ${formattedYear}`;
  }
  return formattedDept || formattedYear;
};

const isValidSocial = (val) => {
  if (!val) return false;
  const str = String(val).trim();
  return str !== '' && str !== '-' && str !== '#' && str.toLowerCase() !== 'none';
};

const getSocialUrl = (platform, val) => {
  if (!isValidSocial(val)) return null;
  const str = String(val).trim();
  if (/^(javascript|data|vbscript):/i.test(str)) return null;
  if (platform === 'email') {
    return null;
  }
  if (str.startsWith('http://') || str.startsWith('https://')) {
    return str;
  }
  if (platform === 'github') {
    const match = str.match(/https?:\/\/[^\s]+/);
    if (match) return match[0];
    return `https://github.com/${str.replace(/[^a-zA-Z0-9-]/g, '')}`;
  }
  if (platform === 'linkedin') {
    if (str.includes(' ')) {
      return `https://www.linkedin.com/search/results/all/?keywords=${encodeURIComponent(str)}`;
    }
    return `https://www.linkedin.com/in/${encodeURIComponent(str)}`;
  }
  return str.startsWith('http') ? str : null;
};

const CORE_TEAM_MEMBERS = [
  {
    id: 'Mohammed-ajmal ',
    name: 'Mohammed Ajmal',
    role: 'President',
    division: 'Executive Committee',
    dept: 'Information Science & Engineering',
    year: 'Third Year',
    image: "src/imgs/Azmal.jpg",
    bio: 'I am a tech enthusiast and an extrovert who loves discovering new topics and learning continuously.',
    quote: 'My code works perfectly until a user touches it 😃',
    socials: {
      linkedin: 'https://www.linkedin.com/in/mohammed-ajmal-a3bb6533a?utm_source=share_via&utm_content=profile&utm_medium=member_android',
      github: 'https://github.com/nnm24is127-droid',
    },
  },
  {
    id: 'ninaad-y',
    name: 'Ninaad Y',
    role: 'Vice President',
    division: 'Executive Committee',
    dept: 'Information Science & Engineering',
    year: '3RD',
    image: "src/imgs/Ninaad.jpg",
    bio: 'A dedicated programmer and national-level athlete who thrives on discipline, focus, and continuous growth. Passionate about coding, problem-solving, and building software solutions, with a creative side that enjoys exploring traditional culinary arts and analog cooking in free time.',
    quote: "Don't try to be better than someone else. Just try to be better than you were yesterday.",
    socials: {
      linkedin: 'https://www.linkedin.com/in/ninaady?utm_source=share_via&utm_content=profile&utm_medium=member_android',
      github: 'https://github.com/ninaad11',
    },
  },
  {
    id: 'chandana-tp',
    name: 'Chandana T P',
    role: 'Secretary',
    division: 'Executive Committee',
    dept: 'Information Science and Technology',
    year: '2ND',
    image: "src/imgs/Chandana T P_.jpg",
    bio: 'I am a confident and motivated Information Science and Technology student who enjoys learning, exploring new technologies, and taking on challenges. I am a quick learner, responsible, and a strong team player who is always ready to contribute, learn, and grow.',
    quote: 'TRY AND TRY ONE DAY YOU CAN FLY',
    socials: {
      linkedin: 'https://www.linkedin.com/in/chandana-t-p-046a04388?utm_source=share_via&utm_content=profile&utm_medium=member_android',
      github: 'https://github.com/Chandanachandu0611-cloud',
    },
  },
  {
    id: 'trisha-s-shetty',
    name: 'Trisha S Shetty',
    role: 'Co-Secretary',
    division: 'Executive Committee',
    dept: 'Artificial Intelligence and Data Science',
    year: '2ND',
    image: "src/imgs/TRISHA S SHETTY.jpg",
    bio: "If I had to describe myself in a few words, I'd say that I've always been interested in learning and trying different things rather than limiting myself to just one area.",
    quote: 'You are allowed to outgrow your own opinion, your own habits. The goal was never to stay the same. The goal was always to grow.',
    socials: {
      linkedin: 'Trisha S Shetty',
      github: 'Trisha123236',
    },
  },
  {
    id: 'suraj-m-p',
    name: 'Suraj M P',
    role: 'Technical Head',
    division: 'Executive Committee',
    dept: 'Computer and Communication Engineering',
    year: '3RD',
    image: "src/imgs/Suraj M P.webp",
    bio: "I'm someone who enjoys building things, exploring new ideas, and turning them into something real. I like taking responsibility, solving problems, and learning along the way.",
    quote: 'I make ideas work. Eventually..',
    socials: {
      linkedin: 'https://www.linkedin.com/in/suraj-m-p-b39001314?utm_source=share_via&utm_content=profile&utm_medium=member_android',
      github: 'https://share.google/62ZTzBB4eUtjHD5Dl',
    },
  },
  {
    id: 'aditya-kudva-k',
    name: 'Aditya Kudva K',
    role: 'Technical Co-Head',
    division: 'Executive Committee',
    dept: 'CSE',
    year: '2ND',
    image: "src/imgs/Aditya Kudva K.jpg",
    bio: 'Tech enthusiast who enjoys building things and living a fun-filled life.',
    quote: 'My life runs on two loops: while(alive) { engineer(); playGames(); }',
    socials: {
      linkedin: 'https://www.linkedin.com/in/aditya-kudva-k',
      github: 'kudva70',
    },
  },
  {
    id: 'madhuresh-kumar',
    name: 'Madhuresh Kumar',
    role: 'Tech Team',
    division: 'Executive Committee',
    dept: 'ISE',
    year: '3RD',
    image: "src/imgs/Madhuresh Kumar_.jpg",
    bio: 'I am a third-year Information Science student with a solid foundation in data structures, database management systems, and software development. Throughout my academic journey, I have developed strong analytical thinking and problem-solving skills, enabling me to design efficient, scalable, and reliable solutions. I have a keen interest in building data-driven applications that can address real-world challenges and create meaningful impact.',
    quote: 'Learn. Build. Fail. Improve. Repeat',
    socials: {
      linkedin: 'https://www.linkedin.com/in/madhuresh-kumar-539607320?utm_source=share_via&utm_content=profile&utm_medium=member_android',
      github: 'https://github.com/Madhuresh01',
    },
  },
  {
    id: 'aadhish-balakrishna-salian',
    name: 'Aadish Balakrishna Salian',
    role: 'Tech Team',
    division: 'Executive Committee',
    dept: 'Computer Science and Engineering',
    year: '3RD',
    image: "src/imgs/Aadish Balakrishna Salian_.jpeg",
    bio: 'I\'m someone who loves turning "What if?" into "Let\'s build it." I enjoy experimenting with technology, solving problems, and constantly leveling up my skills.',
    quote: 'The world changes when imagination learns how to execute',
    socials: {
      linkedin: 'https://www.linkedin.com/in/aadish-balakrishna-salian-7191ba37b/',
      github: 'https://github.com/AadishSalian',
    },
  },
  {
    id: 'anagha',
    name: 'Anagha',
    role: 'Tech Team',
    division: 'Executive Committee',
    dept: 'Information Science and Engineering',
    year: '2ND',
    image: "src/imgs/ANAGHA.webp",
    bio: 'Passionate about technology, innovation, and problem-solving, I enjoy turning ideas into practical solutions. Always curious to learn, build, and take on new challenges.',
    quote: '"My code works. Please don\'t ask why"',
    socials: {
      linkedin: 'https://www.linkedin.com/in/anagha-b24960377?utm_source=share_via&utm_content=profile&utm_medium=member_android',
      github: 'anagha15bhat-lang',
    },
  },
  {
    id: 'poorvi-m-mohare',
    name: 'Poorvi M Mohare',
    role: 'Treasurer',
    division: 'Executive Committee',
    dept: 'Computer Science and Engineering',
    year: '3RD',
    image: "src/imgs/POORVI M MOHARE.jpg",
    bio: "I'm passionate about learning new things and researching new skills. I'm responsible, hardworking, and adaptable.",
    quote: 'Nothing',
    socials: {
      linkedin: 'Poorvi M Mohare',
      github: 'https://github.com/Poorvimmohare',
    },
  },
  {
    id: 'prajwala-vasudev-gouda',
    name: 'Prajwala Vasudev Gouda',
    role: 'Co-Treasurer',
    division: 'Executive Committee',
    dept: 'Information Science',
    year: '3RD',
    image: "src/imgs/Prajwala Gouda.jpg",
    bio: "I'm a curious and enthusiastic person who loves learning new things, taking up challenges, and working with people. I enjoy coding, leading teams, and turning ideas into reality. I'm always excited to learn, contribute, and have some fun along the way! 😊",
    quote: '"Do it scared, do it anyway. A little chaos, a lot of curiosity."',
    socials: {
      linkedin: 'prajwalagouda',
      github: 'prajwalagouda',
    },
  },
  {
    id: 'thaush-j',
    name: 'THANUSH J',
    role: 'Event Head',
    division: 'Executive Committee',
    dept: 'Cybersecurity',
    year: '3RD',
    image: "src/imgs/Thanush J.webp",
    bio: 'Cybersecurity student. Tech enthusiast. Problem solver. Always curious, always learning, and I am Batman.',
    quote: 'Good morning, good afternoon, good evening, and good night!',
    socials: {
      linkedin: 'https://www.linkedin.com/in/thanush-j-a24495326?utm_source=share&utm_campaign=share_via&utm_content=profile&utm_medium=android_app',
      github: 'https://github.com/ThanushJ46',
    },
  },
  {
    id: 'avismayi-hs-gowda',
    name: 'Avismayi HS Gowda',
    role: 'Event Co-Head',
    division: 'Executive Committee',
    dept: 'Information Science',
    year: '2ND',
    image: "src/imgs/Avismayi HS Gowda_.jpg",
    bio: "I'm a responsible, enthusiastic, and approachable person who enjoys taking initiative and being involved in new experiences. I'm a quick learner and enjoy working with people, especially in team-based activities. I like organizing and coordinating things, and I always try to give my best when I take up a responsibility. I'm also someone who is open to learning from others and continuously improving myself.",
    quote: "You don't have to be perfect, you just have to be willing to learn.",
    socials: {
      linkedin: 'Avismayi Gowda',
      github: 'Avismayi gowda',
    },
  },
  {
    id: 'tharun-v-shettigar',
    name: 'Tharun V Shettigar',
    role: 'Events Team',
    division: 'Executive Committee',
    dept: 'Electrical and Electronics Engineering',
    year: '3RD',
    image: "src/imgs/Tharun V Shettigar .jpeg",
    bio: 'Curious, eager to learn, lifelong learner.',
    quote: 'Engineer: 1% inspiration, 99% troubleshooting',
    socials: {
      linkedin: 'https://www.linkedin.com/in/mr-tharun-v-shettigar-721630298?utm_source=share_via&utm_content=profile&utm_medium=member_android',
      github: 'nnm24ee123-THARUN (nnm24ee123-THARUN)',
    },
  },
  {
    id: 'karthik-shenoy',
    name: 'Karthik Shenoy',
    role: 'Events Team',
    division: 'Executive Committee',
    dept: 'Information Science',
    year: '3RD',
    image: "src/imgs/Karthik Shenoy_.jpg",
    bio: "So what's my story? It's long, twisted, and not finished yet...",
    quote: "I'll figure it out somehow",
    socials: {
      linkedin: 'https://www.linkedin.com/in/karthik-shenoy-003423321?utm_source=share_via&utm_content=profile&utm_medium=member_ios',
      github: 'https://github.com/karthikshenoy444',
    },
  },
  {
    id: 'nithish-s-kumar',
    name: 'Nithish S Kumar',
    role: 'Head Design',
    division: 'Executive Committee',
    dept: 'Information Science',
    year: '3RD',
    image: "src/imgs/Nithish Kumar.webp",
    bio: 'A curious, ambitious, and practical tech student who learns fast, loves hands-on work, and keeps things simple 🚀',
    quote: '"My destination changes. My algorithm doesn\'t."',
    socials: {
      linkedin: 'Nithish S Kumar',
      github: 'Nithishh21',
    },
  },
  {
    id: 'haima-krishna',
    name: 'Haima Krishna',
    role: 'Design Co-Head',
    division: 'Executive Committee',
    dept: 'Robotics and AI',
    year: '3RD',
    image: "src/imgs/Haima Krishna_.jpg",
    bio: "I'm Haima Krishna, a Robotics & AI Engineering student passionate about AI, computer vision, robotics, and industrial automation. I enjoy turning ideas into practical projects and exploring how intelligent technology can solve real-world problems.",
    quote: '"Dreams on my mind, deadlines behind" 💀',
    socials: {
      linkedin: 'https://www.linkedin.com/in/haima-krishna-25h06?utm_source=share_via&utm_content=profile&utm_medium=member_android',
      github: 'https://github.com/Haima18',
    },
  },
  {
    id: 'mayur-r-shetty',
    name: 'Mayur R Shetty',
    role: 'Design Team',
    division: 'Executive Committee',
    dept: 'ISE',
    year: '3RD',
    image: "src/imgs/Mayur Shetty.jpg",
    bio: 'Creative and curious tech enthusiast who loves learning and building.',
    quote: 'Keep it simple, keep learning',
    socials: {
      linkedin: 'https://www.linkedin.com/in/mayur-r-shetty?utm_source=share_via&utm_content=profile&utm_medium=member_android',
      github: 'https://github.com/mayurshettyy',
    },
  },
  {
    id: 'anika-h-p',
    name: 'Anika H P',
    role: 'Content Head',
    division: 'Executive Committee',
    dept: 'Information Science and Engineering',
    year: '2ND',
    image: "src/imgs/Anika H P_.jpg",
    bio: 'I am a passionate and enthusiastic student with a strong interest in technology and creative problem-solving. I enjoy learning new technical skills, exploring innovative ideas, and working on projects that turn concepts into practical solutions. I am a quick learner, responsible team member, and good collaborator. As part of the Technical Team, I would like to contribute my skills, learn from others, and help the club successfully execute its technical projects and events.',
    quote: 'Where Ideas Find Their Voice',
    socials: {
      linkedin: 'anika-hp-44248a381',
      github: 'anikahp3001',
    },
  },
  {
    id: 'niharika-k-addoni',
    name: 'Niharika K Addoni',
    role: 'Content Co-Head',
    division: 'Executive Committee',
    dept: 'Information Science',
    year: '3RD',
    image: "src/imgs/Niharika K Addoni.jpg",
    bio: 'I am a creative, responsible, and enthusiastic person with good communication and teamwork skills. I enjoy event management, marketing, and exploring new ideas. I am always willing to learn, take initiative, and contribute positively to the team.',
    quote: 'Content Co-Head — 10% ideas, 90% "wait, let\'s make it better"',
    socials: {
      linkedin: 'https://www.linkedin.com/in/niharika-k-addoni-23b89532a?utm_source=share_via&utm_content=profile&utm_medium=member_android',
      github: 'niharikaaddoni https://share.google/QPAVB2QbrQdlGGUqX',
    },
  },
  {
    id: 'neha-p-shetty',
    name: 'Neha P Shetty',
    role: 'Content Co-Head',
    division: 'Executive Committee',
    dept: 'ISE',
    year: '3RD',
    image: "src/imgs/Neha P Shetty.jpg",
    bio: 'I am curious and enjoy learning new things. I have a strong interest in technology and exploring new ideas. I believe in improving myself continuously and gaining new experiences. I enjoy teamwork and aim to build a successful career through dedication.',
    quote: 'Content Co-Head — 10% planning, "Wait let\'s make it interesting"',
    socials: {
      linkedin: 'https://www.linkedin.com/in/neha-p-shetty-41701a330?utm_source=share_via&utm_content=profile&utm_medium=member_android',
      github: 'nehapshetty https://github.com/nehapshetty',
    },
  },
  {
    id: 'likithraj',
    name: 'LIKITHRAJ',
    role: 'Content Core',
    division: 'Executive Committee',
    dept: 'Information Science Engineering',
    year: '3RD',
    image: "src/imgs/Likith.jpeg",
    bio: 'Passionate about content creation, communication, and contributing to the IEEE Student Branch initiatives.',
    quote: 'Happy to work for IEEE',
    socials: {
      linkedin: '#',
      github: '#',
    },
  },
  {
    id: 'bhavish-m-kumar',
    name: 'Bhavish Kumar M',
    role: 'Marketing Head',
    division: 'Executive Committee',
    dept: 'ECE(ACT)',
    year: '3RD',
    image: "/src/imgs/Bhavish Kumar M_ .jpg",
    bio: 'Marketing Head at IEEE, always juggling multiple clubs and events. Into sports and I love turning ideas into things people actually notice and talk about.',
    quote: 'Marketing Head — 50% content creation, 50% chasing people for likes and shares.',
    socials: {
      linkedin: 'bhavish-kumar-m-27a3243a0',
      github: 'bhavishh07',
    },
  },
  {
    id: 'jiya-bawankar',
    name: 'Jiya Bawankar',
    role: 'Marketing Co-Head',
    division: 'Executive Committee',
    dept: 'Biotechnology',
    year: '2ND',
    image: "/src/imgs/Jiya bawankar_.webp",
    bio: "I'm a curious, creative, and enthusiastic person who enjoys learning new things and taking on new challenges. I'm currently pursuing B.Tech in Biotechnology, and I'm especially interested in combining my technical knowledge with creativity, communication, and teamwork. I'm someone who likes being involved in events and activities, takes responsibility seriously, and always tries to improve myself. I would describe myself as adaptable, approachable, and willing to step out of my comfort zone to gain new experiences.",
    quote: '"Don\'t wait for the right opportunity, create it."',
    socials: {
      linkedin: 'https://www.linkedin.com/in/jiya-bawankar-ba174a379',
      github: '-',
    },
  },
  {
    id: 'grahith-kumar-b',
    name: 'Grahith Kumar B',
    role: 'Marketing Team',
    division: 'Executive Committee',
    dept: 'Artificial Intelligence and Machine Learning',
    year: '3RD',
    image: "src/imgs/Grahith Kumar B_.jpg",
    bio: 'I am an Artificial Intelligence and Machine Learning student with a strong interest in technology, marketing, and creative problem-solving. I enjoy learning new skills, working with teams, and taking part in projects and college activities that help me grow both technically and professionally.',
    quote: 'Success is not final, failure is not fatal; it is the courage to continue that counts.',
    socials: {
      linkedin: 'https://www.linkedin.com/in/grahith-kumar-b-395a5b325?utm_source=share_via&utm_content=profile&utm_medium=member_android',
      github: 'https://github.com/Grahithkumar2006',
    },
  },
];

export default function TeamPage() {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedMember, setSelectedMember] = useState(null);
  const [isMobile, setIsMobile] = useState(false);
  const [resetTimerKey, setResetTimerKey] = useState(0);
  const containerRef = useRef(null);
  const touchStartRef = useRef(null);
  const wheelAccumulator = useRef(0);
  const wheelTimeout = useRef(null);

  const resetTimer = useCallback(() => {
    setResetTimerKey((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 640);
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Auto-slide: advances every 3s, loops back to start after the last card.
  // Pauses when a member details popup is open or reduced motion is preferred.
  useEffect(() => {
    if (selectedMember || prefersReducedMotion()) return;

    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % CORE_TEAM_MEMBERS.length);
    }, 3000);

    return () => clearInterval(timer);
  }, [selectedMember, resetTimerKey]);

  const handleNext = useCallback(() => {
    setCurrentIndex((prev) => Math.min(prev + 1, CORE_TEAM_MEMBERS.length - 1));
    resetTimer();
  }, [resetTimer]);

  const handlePrev = useCallback(() => {
    setCurrentIndex((prev) => Math.max(prev - 1, 0));
    resetTimer();
  }, [resetTimer]);

  const goToIndex = (index) => {
    setCurrentIndex(index);
    resetTimer();
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (selectedMember) {
        if (e.key === 'Escape') {
          setSelectedMember(null);
        }
        return;
      }
      if (e.key === 'ArrowLeft') {
        handlePrev();
      } else if (e.key === 'ArrowRight') {
        handleNext();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handlePrev, handleNext, selectedMember]);

  const handleTouchStart = (e) => {
    touchStartRef.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e) => {
    if (touchStartRef.current === null) return;
    const touchEnd = e.changedTouches[0].clientX;
    const diff = touchStartRef.current - touchEnd;
    if (Math.abs(diff) > 40) {
      if (diff > 0) {
        handleNext();
      } else {
        handlePrev();
      }
    }
    touchStartRef.current = null;
  };

  const handleTouchCancel = () => {
    touchStartRef.current = null;
  };

  useEffect(() => {
    return () => {
      if (wheelTimeout.current) clearTimeout(wheelTimeout.current);
    };
  }, []);

  const handleWheel = (e) => {
    if (selectedMember) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 15) {
      wheelAccumulator.current += e.deltaX;

      if (wheelTimeout.current) clearTimeout(wheelTimeout.current);

      if (Math.abs(wheelAccumulator.current) > 50) {
        if (wheelAccumulator.current > 0) {
          handleNext();
        } else {
          handlePrev();
        }
        wheelAccumulator.current = 0;
      }

      wheelTimeout.current = setTimeout(() => {
        wheelAccumulator.current = 0;
      }, 150);
    }
  };

  const handleCardClick = (member, index) => {
    setCurrentIndex(index);
    setSelectedMember(member);
    resetTimer();
  };

  const activeMember = CORE_TEAM_MEMBERS[currentIndex];
  const selectedTheme = selectedMember ? getDepartmentTheme(selectedMember.role) : null;

  return (
    <div className="pt-20 sm:pt-24 pb-16 select-none overflow-x-hidden">
      {/* Page Header */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 pb-3 sm:pb-4 text-center">
        <p className="mb-5 font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-ieee-blue dark:text-ieee-teal">
          [&nbsp;Executive Committee &amp; Leads · 2026–2027&nbsp;]
        </p>
        <h1 className="hero-display text-slate-900 dark:text-white" style={{ fontSize: 'clamp(2.6rem, 6.2vw, 5rem)' }}>
          The engineers behind <span className="text-ieee-teal">IEEE NMAMIT</span>
        </h1>
      </section>

      {/* 3D Barrel Carousel Stage */}
      <div
        ref={containerRef}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        onWheel={handleWheel}
        className="relative w-full max-w-6xl mx-auto h-[390px] sm:h-[420px] flex items-center justify-center my-2"
        style={{ perspective: isMobile ? '850px' : '1200px' }}
      >
        {/* Left Arrow Button */}
        <button
          type="button"
          onClick={handlePrev}
          disabled={currentIndex === 0}
          className={`absolute left-3 sm:left-6 z-40 w-10 h-10 sm:w-11 sm:h-11 rounded-lg border flex items-center justify-center transition-colors duration-200 cursor-pointer ${
            currentIndex === 0
              ? 'border-slate-200 dark:border-zinc-800 bg-slate-100 dark:bg-zinc-900 text-slate-400 dark:text-zinc-600 cursor-not-allowed'
              : 'border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-400 dark:hover:border-zinc-500 active:scale-95'
          }`}
          aria-label="Previous member"
        >
          <ChevronLeft size={20} />
        </button>

        {/* Right Arrow Button */}
        <button
          type="button"
          onClick={handleNext}
          disabled={currentIndex === CORE_TEAM_MEMBERS.length - 1}
          className={`absolute right-3 sm:right-6 z-40 w-10 h-10 sm:w-11 sm:h-11 rounded-lg border flex items-center justify-center transition-colors duration-200 cursor-pointer ${
            currentIndex === CORE_TEAM_MEMBERS.length - 1
              ? 'border-slate-200 dark:border-zinc-800 bg-slate-100 dark:bg-zinc-900 text-slate-400 dark:text-zinc-600 cursor-not-allowed'
              : 'border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-400 dark:hover:border-zinc-500 active:scale-95'
          }`}
          aria-label="Next member"
        >
          <ChevronRight size={20} />
        </button>

        {/* 3D Drum Container */}
        <div
          className="relative w-full h-full flex items-center justify-center"
          style={{ transformStyle: 'preserve-3d' }}
        >
          {CORE_TEAM_MEMBERS.map((member, index) => {
            const offset = index - currentIndex;

            if (Math.abs(offset) > 4) return null;

            const theme = getDepartmentTheme(member.role);
            const isCore = isCoreMember(member.role);

            const angleStep = isMobile ? 22 : 18;
            const spacingStep = isMobile ? 180 : 240;
            const depthStep = isMobile ? 65 : 80;
            const scaleStep = isMobile ? 0.08 : 0.06;

            const rotateY = -offset * angleStep;
            const translateX = offset * spacingStep;
            const translateZ = -Math.abs(offset) * depthStep;
            const scale = Math.max(0.7, 1 - Math.abs(offset) * scaleStep);
            const opacity = Math.max(0.2, 1 - Math.abs(offset) * 0.22);
            const isCenter = offset === 0;

            return (
              <div
                key={member.id}
                onClick={() => handleCardClick(member, index)}
                className={`absolute cursor-pointer transition-all duration-[0.4s] ease-out will-change-transform ${
                  isCenter ? 'z-30' : 'z-10'
                }`}
                style={{
                  transform: `translateX(${translateX}px) translateZ(${translateZ}px) rotateY(${rotateY}deg) scale(${scale})`,
                  transformOrigin: 'center center',
                  opacity: opacity,
                  transitionDuration: '0.4s',
                }}
              >
                {/* Simple Flat Profile Card */}
                <div
                  className={`group relative w-[260px] sm:w-[290px] h-[350px] sm:h-[380px] rounded-lg transition-all duration-[0.4s] flex flex-col overflow-hidden ${
                    isCenter
                      ? `bg-white dark:bg-zinc-900 border-2 ${theme.activeBorder}`
                      : 'bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 hover:border-slate-400 dark:hover:border-zinc-700'
                  }`}
                  style={{
                    maxHeight: '80vh',
                  }}
                >
                  {/* Photo Section */}
                  <div className="relative w-full h-[190px] sm:h-[215px] overflow-hidden bg-slate-100 dark:bg-zinc-800 shrink-0">
                    <img
                      src={getMemberImage(member.image)}
                      alt={member.name}
                      loading="lazy"
                      decoding="async"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=600&q=80';
                      }}
                      className="w-full h-full object-cover object-center"
                    />
                  </div>

                  {/* Plain Text Labels & Info */}
                  <div className="p-3 sm:p-3.5 flex flex-col justify-between flex-1">
                    <div className="flex flex-col items-center text-center w-full">
                      {/* Name */}
                      <h3
                        className={`leading-tight mb-1 w-full text-center whitespace-normal ${
                          isCore
                            ? 'text-lg sm:text-[1.2rem] font-extrabold text-slate-900 dark:text-white'
                            : `text-base sm:text-[1.05rem] font-bold ${
                                isCenter ? 'text-slate-900 dark:text-white' : 'text-slate-800 dark:text-zinc-200'
                              }`
                        }`}
                        style={{ textWrap: 'balance' }}
                      >
                        {member.name.replace(/\n/g, ' ').trim()}
                      </h3>

                      {/* Designation */}
                      <p
                        className={`text-[1.05rem] sm:text-[1.1rem] font-bold ${theme.roleText} mb-0.5 truncate w-full text-center`}
                      >
                        {member.role.trim()}
                      </p>

                      {/* Department / Year */}
                      <p className="text-[0.85rem] sm:text-[0.95rem] text-slate-500 dark:text-zinc-400 truncate w-full text-center">
                        {formatDeptYear(member.dept, member.year)}
                      </p>
                    </div>

                    {/* Footer Row */}
                    <div className="pt-2 border-t border-slate-200 dark:border-zinc-800 flex flex-col items-center justify-center gap-1.5 mt-auto w-full">
                      <span className="text-[0.75rem] sm:text-xs text-slate-500 dark:text-zinc-400 w-full text-center truncate">
                        {member.division}
                      </span>
                      <div className="flex items-center gap-1 text-[0.8rem] sm:text-xs text-[#0090FF] dark:text-[#38bdf8] font-semibold group-hover:underline">
                        <span>View Details</span>
                        <ArrowRight size={12} />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Plain Text Position Label */}
      <div className="mt-3 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
        <span>{currentIndex + 1} of {CORE_TEAM_MEMBERS.length}</span>
        <span>·</span>
        <span className={`font-bold ${getDepartmentTheme(activeMember?.role).roleText}`}>
          {activeMember?.role?.trim()}
        </span>
      </div>

      {/* Modal Profile Zoom */}
      {selectedMember && (
        <Suspense fallback={null}>
          <TeamMemberModal
            member={selectedMember}
            theme={selectedTheme}
            imageUrl={getMemberImage(selectedMember.image)}
            formattedDeptYear={formatDeptYear(selectedMember.dept, selectedMember.year)}
            linkedinUrl={getSocialUrl('linkedin', selectedMember.socials?.linkedin)}
            githubUrl={getSocialUrl('github', selectedMember.socials?.github)}
            emailUrl={getSocialUrl('email', selectedMember.socials?.email)}
            onClose={() => setSelectedMember(null)}
          />
        </Suspense>
      )}
    </div>
  );
}

