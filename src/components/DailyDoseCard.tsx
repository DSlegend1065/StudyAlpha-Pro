import React, { useState, useEffect } from 'react';
import { Quote, Sparkles, RefreshCw, Copy, Check, Heart, Share2, Flame, Trophy } from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

export interface MotivationalQuote {
  id: number;
  text: string;
  author: string;
  category: string;
  tagline: string;
}

export const MOTIVATIONAL_QUOTES: MotivationalQuote[] = [
  {
    id: 1,
    text: "The secret to getting ahead is getting started. Small steps every single day lead to massive results.",
    author: "Mark Twain",
    category: "Consistency",
    tagline: "Start Today"
  },
  {
    id: 2,
    text: "Success isn't always about greatness. It's about consistency. Consistent hard work leads to success. Greatness will come.",
    author: "Dwayne Johnson",
    category: "Persistence",
    tagline: "Stay Dedicated"
  },
  {
    id: 3,
    text: "Don't limit your challenges. Challenge your limits. You are far more capable than your current fear suggests.",
    author: "Jerry Dunn",
    category: "Mindset",
    tagline: "Push Harder"
  },
  {
    id: 4,
    text: "The expert in anything was once a beginner. Embrace the struggle today; it is building your strength for tomorrow.",
    author: "Helen Hayes",
    category: "Growth",
    tagline: "Keep Learning"
  },
  {
    id: 5,
    text: "You don't have to be great to start, but you have to start to be great. Open your notes and take step one.",
    author: "Zig Ziglar",
    category: "Action",
    tagline: "Action Over Fear"
  },
  {
    id: 6,
    text: "Hard work beats talent when talent doesn't work hard. Your effort will always bridge the gap.",
    author: "Tim Notke",
    category: "Effort",
    tagline: "Outwork Yesterday"
  },
  {
    id: 7,
    text: "Study while others are sleeping; work while others are loafing; prepare while others are wishing; and dream while others are wishing.",
    author: "William Arthur Ward",
    category: "Focus",
    tagline: "Disciplined Focus"
  },
  {
    id: 8,
    text: "Believe you can and you're halfway there. Your mindset determines your board exam destination.",
    author: "Theodore Roosevelt",
    category: "Confidence",
    tagline: "Believe in Yourself"
  },
  {
    id: 9,
    text: "It always seems impossible until it's done. Break down big chapters into tiny daily targets.",
    author: "Nelson Mandela",
    category: "Resilience",
    tagline: "Conquer the Impossible"
  },
  {
    id: 10,
    text: "There are no secrets to success. It is the result of preparation, hard work, and learning from failure.",
    author: "Colin Powell",
    category: "Preparation",
    tagline: "Prepare Thoroughly"
  },
  {
    id: 11,
    text: "Your time is limited, so don't waste it living someone else's life. Focus 100% on your own academic goals.",
    author: "Steve Jobs",
    category: "Purpose",
    tagline: "Own Your Path"
  },
  {
    id: 12,
    text: "Action is the foundational key to all success. Stop waiting for the perfect mood; action creates motivation.",
    author: "Pablo Picasso",
    category: "Action",
    tagline: "Do It Now"
  },
  {
    id: 13,
    text: "Patience, persistence and perspiration make an unbeatable combination for success.",
    author: "Napoleon Hill",
    category: "Persistence",
    tagline: "Grind Steadily"
  },
  {
    id: 14,
    text: "Discipline is choosing between what you want now and what you want most.",
    author: "Abraham Lincoln",
    category: "Discipline",
    tagline: "Master Discipline"
  },
  {
    id: 15,
    text: "The future belongs to those who prepare for it today. Master Class 10th concepts step by step.",
    author: "Malcolm X",
    category: "Future",
    tagline: "Build Your Future"
  },
  {
    id: 16,
    text: "Focus is a muscle. The more you practice ignoring distractions, the stronger your concentration becomes.",
    author: "Cal Newport",
    category: "Deep Work",
    tagline: "Zero Distractions"
  },
  {
    id: 17,
    text: "Small daily improvements over time lead to stunning results. 1% better every single day.",
    author: "Robin Sharma",
    category: "Growth",
    tagline: "1% Rule"
  },
  {
    id: 18,
    text: "Fall seven times, stand up eight. Exam mistakes are valuable practice opportunities for board exams.",
    author: "Japanese Proverb",
    category: "Resilience",
    tagline: "Bounce Back"
  },
  {
    id: 19,
    text: "Motivation gets you going, but habit is what keeps you growing.",
    author: "Jim Ryun",
    category: "Habits",
    tagline: "Build Good Habits"
  },
  {
    id: 20,
    text: "Don't watch the clock; do what it does. Keep going without hesitation.",
    author: "Sam Levenson",
    category: "Time",
    tagline: "Keep Moving"
  }
];

// Helper to calculate daily index based on current date
function getDailyQuoteIndex(): number {
  const today = new Date();
  const dateStr = `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`;
  let hash = 0;
  for (let i = 0; i < dateStr.length; i++) {
    hash = dateStr.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(hash) % MOTIVATIONAL_QUOTES.length;
}

export const DailyDoseCard: React.FC = () => {
  const [currentIndex, setCurrentIndex] = useState<number>(getDailyQuoteIndex);
  const [copied, setCopied] = useState<boolean>(false);
  const [liked, setLiked] = useState<boolean>(false);
  const [isRotating, setIsRotating] = useState<boolean>(false);

  const currentQuote = MOTIVATIONAL_QUOTES[currentIndex];

  useEffect(() => {
    // Check if liked in localStorage
    try {
      const savedLikes = JSON.parse(localStorage.getItem('study_alpha_liked_quotes') || '[]');
      setLiked(savedLikes.includes(currentQuote.id));
    } catch {
      setLiked(false);
    }
  }, [currentIndex, currentQuote.id]);

  const handleNextQuote = () => {
    playSound('tap');
    triggerHaptic('light');
    setIsRotating(true);

    setTimeout(() => {
      setCurrentIndex((prev) => (prev + 1) % MOTIVATIONAL_QUOTES.length);
      setIsRotating(false);
    }, 200);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(`"${currentQuote.text}" — ${currentQuote.author} (Study Alpha Pro)`);
      setCopied(true);
      playSound('complete');
      triggerHaptic('success');
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const handleToggleLike = () => {
    playSound('tap');
    triggerHaptic('medium');
    const newLiked = !liked;
    setLiked(newLiked);

    try {
      const savedLikes: number[] = JSON.parse(localStorage.getItem('study_alpha_liked_quotes') || '[]');
      if (newLiked) {
        if (!savedLikes.includes(currentQuote.id)) savedLikes.push(currentQuote.id);
      } else {
        const idx = savedLikes.indexOf(currentQuote.id);
        if (idx > -1) savedLikes.splice(idx, 1);
      }
      localStorage.setItem('study_alpha_liked_quotes', JSON.stringify(savedLikes));
    } catch {}
  };

  // Formatted date string e.g. "TODAY • OCT 8, 2026"
  const formattedDate = new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }).toUpperCase();

  return (
    <div className="relative overflow-hidden rounded-3xl border border-blue-500/20 dark:border-blue-500/30 bg-gradient-to-br from-blue-900/10 via-slate-900/40 to-indigo-900/10 dark:from-blue-950/40 dark:via-slate-950 dark:to-purple-950/40 p-5 sm:p-6 shadow-lg shadow-blue-950/20 backdrop-blur-md font-sans group">
      
      {/* Background Decorative Accent Glows */}
      <div className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full bg-blue-500/15 blur-2xl" />
      <div className="pointer-events-none absolute -left-12 -bottom-12 h-36 w-36 rounded-full bg-amber-500/10 blur-2xl" />

      {/* Header Bar */}
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200/60 dark:border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-600/30">
            <Flame className="w-4 h-4 text-amber-300 fill-amber-300 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
                Daily Dose
              </span>
              <span className="rounded-full bg-amber-500/15 dark:bg-amber-400/20 border border-amber-500/30 px-2 py-0.5 text-[10px] font-black text-amber-600 dark:text-amber-300 uppercase">
                Motivational Boost
              </span>
            </div>
            <p className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400">
              {formattedDate} &bull; {currentQuote.tagline}
            </p>
          </div>
        </div>

        {/* Top-right Tag */}
        <div className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-blue-500/10 dark:bg-blue-400/10 border border-blue-500/20 px-2.5 py-1 text-[11px] font-black text-blue-600 dark:text-blue-300">
          <Trophy className="w-3.5 h-3.5 text-amber-400" />
          <span>{currentQuote.category}</span>
        </div>
      </div>

      {/* Quote Main Display Area */}
      <div className={`py-4 transition-all duration-300 ${isRotating ? 'opacity-30 scale-95' : 'opacity-100 scale-100'}`}>
        <div className="relative pl-7 sm:pl-9">
          <Quote className="absolute left-0 top-0 w-6 h-6 sm:w-7 sm:h-7 text-blue-500/40 dark:text-blue-400/40 -scale-x-100" />
          <p className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100 leading-relaxed italic">
            "{currentQuote.text}"
          </p>
          <div className="mt-2.5 flex items-center gap-2">
            <div className="h-0.5 w-6 bg-amber-500/60 rounded-full" />
            <span className="text-xs font-black text-slate-900 dark:text-amber-300 uppercase tracking-wider">
              {currentQuote.author}
            </span>
          </div>
        </div>
      </div>

      {/* Footer Controls Bar */}
      <div className="pt-3 border-t border-slate-200/60 dark:border-white/10 flex items-center justify-between gap-3 text-xs font-bold">
        <div className="flex items-center gap-2">
          {/* Like / Favorite Button */}
          <button
            type="button"
            onClick={handleToggleLike}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border transition active:scale-95 cursor-pointer ${
              liked
                ? 'bg-rose-500/15 border-rose-500/40 text-rose-500 dark:text-rose-400'
                : 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:text-rose-500'
            }`}
            title={liked ? 'Saved to Favorites' : 'Save Quote'}
          >
            <Heart className={`w-3.5 h-3.5 ${liked ? 'fill-current text-rose-500' : ''}`} />
            <span className="text-[11px] font-black">{liked ? 'Saved' : 'Save'}</span>
          </button>

          {/* Copy Button */}
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-sky-400 transition active:scale-95 cursor-pointer"
            title="Copy Quote Text"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            <span className="text-[11px] font-black">{copied ? 'Copied!' : 'Copy'}</span>
          </button>
        </div>

        {/* Next / Refresh Quote Button */}
        <button
          type="button"
          onClick={handleNextQuote}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black shadow-sm transition active:scale-95 cursor-pointer"
          title="Get Another Motivational Quote"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRotating ? 'animate-spin' : ''}`} />
          <span className="text-[11px] uppercase tracking-wider">New Quote</span>
        </button>
      </div>

    </div>
  );
};
