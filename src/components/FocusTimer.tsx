import React, { useState, useEffect } from 'react';
import { Play, Pause, RotateCcw, Timer, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface FocusTimerProps {
  isOpen: boolean;
  onClose: () => void;
}

export const FocusTimer: React.FC<FocusTimerProps> = ({ isOpen, onClose }) => {
  const { soundEnabled, hapticsEnabled } = useAuth();
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [isActive, setIsActive] = useState(false);
  const [mode, setMode] = useState<'work' | 'break'>('work');

  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    if (isActive && secondsLeft > 0) {
      interval = setInterval(() => {
        setSecondsLeft((prev) => prev - 1);
      }, 1000);
    } else if (secondsLeft === 0 && isActive) {
      setIsActive(false);
      playSound('complete', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      if (mode === 'work') {
        setMode('break');
        setSecondsLeft(5 * 60);
      } else {
        setMode('work');
        setSecondsLeft(25 * 60);
      }
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isActive, secondsLeft, mode, soundEnabled, hapticsEnabled]);

  if (!isOpen) return null;

  const toggleTimer = () => {
    playSound('tap', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setIsActive(!isActive);
  };

  const resetTimer = () => {
    playSound('tap', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setIsActive(false);
    setSecondsLeft(mode === 'work' ? 25 * 60 : 5 * 60);
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const totalSecs = mode === 'work' ? 25 * 60 : 5 * 60;
  const progressPercent = ((totalSecs - secondsLeft) / totalSecs) * 100;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-fadeIn">
      <div className="relative w-full max-w-sm rounded-3xl border border-indigo-500/30 bg-slate-950 p-6 shadow-2xl text-slate-100 text-center animate-bounce-modal">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 rounded-full p-2 text-slate-400 hover:text-white hover:bg-slate-800 btn-bounce"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center justify-center gap-2 mb-2">
          <Timer className="w-5 h-5 text-indigo-400" />
          <h2 className="text-base font-bold text-white">Pomodoro Focus Timer</h2>
        </div>

        <div className="flex justify-center gap-2 my-4">
          <button
            onClick={() => {
              setMode('work');
              setSecondsLeft(25 * 60);
              setIsActive(false);
            }}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold btn-bounce ${
              mode === 'work' ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30' : 'bg-slate-800 text-slate-400'
            }`}
          >
            Study (25m)
          </button>
          <button
            onClick={() => {
              setMode('break');
              setSecondsLeft(5 * 60);
              setIsActive(false);
            }}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold btn-bounce ${
              mode === 'break' ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30' : 'bg-slate-800 text-slate-400'
            }`}
          >
            Break (5m)
          </button>
        </div>

        {/* Circular Progress Display */}
        <div className="relative my-6 mx-auto w-40 h-40 flex items-center justify-center">
          <svg className="w-full h-full transform -rotate-90">
            <circle
              cx="80"
              cy="80"
              r="70"
              className="stroke-slate-800"
              strokeWidth="10"
              fill="transparent"
            />
            <circle
              cx="80"
              cy="80"
              r="70"
              className={mode === 'work' ? 'stroke-indigo-500' : 'stroke-emerald-500'}
              strokeWidth="10"
              strokeDasharray={440}
              strokeDashoffset={440 - (440 * progressPercent) / 100}
              strokeLinecap="round"
              fill="transparent"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-3xl font-extrabold font-mono tracking-wider text-white">
              {formatTime(secondsLeft)}
            </span>
            <span className="text-[11px] font-medium text-slate-400 uppercase tracking-widest mt-1">
              {mode === 'work' ? 'Deep Work' : 'Rest Break'}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-center gap-4 mt-2">
          <button
            onClick={toggleTimer}
            className={`flex items-center justify-center h-12 w-12 rounded-full shadow-lg btn-bounce ${
              isActive ? 'bg-amber-600 text-white' : 'bg-indigo-600 text-white'
            }`}
          >
            {isActive ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
          </button>
          <button
            onClick={resetTimer}
            className="flex items-center justify-center h-10 w-10 rounded-full bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 btn-bounce"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
