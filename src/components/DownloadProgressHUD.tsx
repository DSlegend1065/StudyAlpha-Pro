import React, { useState } from 'react';
import { Download, CheckCircle, X, ChevronDown, ChevronUp, AlertCircle, Sparkles } from 'lucide-react';
import { useLectureDownload, ActiveDownload } from '../context/LectureDownloadContext';

export const DownloadProgressHUD: React.FC = () => {
  const { activeDownloads, dismissDownload, cancelDownload } = useLectureDownload();
  const [isMinimized, setIsMinimized] = useState(false);

  if (activeDownloads.length === 0) return null;

  return (
    <aside
      aria-label="Active Lecture Downloads"
      className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-[990] w-[calc(100vw-2rem)] sm:w-96 max-w-full font-sans select-none animate-in fade-in slide-in-from-bottom-4 duration-300 pointer-events-auto"
    >
      <div className="rounded-2xl border border-white/15 dark:border-white/10 bg-slate-900/95 dark:bg-[#070b14]/95 text-white shadow-2xl backdrop-blur-2xl overflow-hidden ring-1 ring-white/10">
        {/* Header Strip */}
        <div className="flex items-center justify-between px-4 py-3 bg-white/5 border-b border-white/10">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-blue-600/30 border border-blue-500/40 flex items-center justify-center text-blue-400">
              <Download className="w-4 h-4 animate-bounce" />
            </div>
            <div>
              <h4 className="text-xs font-black tracking-tight uppercase flex items-center gap-1.5 text-white">
                <span>Lecture Downloads</span>
                <span className="px-1.5 py-0.2 rounded-full bg-blue-500/30 text-blue-300 text-[10px] font-mono">
                  {activeDownloads.length}
                </span>
              </h4>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => setIsMinimized(!isMinimized)}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              title={isMinimized ? 'Expand' : 'Minimize'}
              aria-label={isMinimized ? 'Expand download panel' : 'Minimize download panel'}
            >
              {isMinimized ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Downloads Body */}
        {!isMinimized && (
          <div className="p-3 space-y-3 max-h-72 overflow-y-auto divide-y divide-white/10">
            {activeDownloads.map((item: ActiveDownload) => {
              const isDone = item.status === 'completed';
              const isErr = item.status === 'error';

              return (
                <div key={item.id} className="pt-2 first:pt-0 space-y-2">
                  {/* Title & Quality Badge */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-white truncate leading-snug" title={item.material.title}>
                        {item.material.title}
                      </p>
                      <div className="flex items-center gap-2 mt-0.5 text-[10px] text-slate-400 font-medium">
                        <span className="text-sky-400 font-semibold">{item.quality}</span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">
                          Chunk {item.currentChunk}/{item.totalChunks}
                        </span>
                        {item.speedMBps > 0 && !isDone && (
                          <>
                            <span>·</span>
                            <span className="font-mono tabular-nums text-slate-300">{item.speedMBps} MB/s</span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Action button: Cancel or Dismiss */}
                    <div className="shrink-0 flex items-center gap-1">
                      {isDone ? (
                        <button
                          onClick={() => dismissDownload(item.id)}
                          className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                          title="Dismiss"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <button
                          onClick={() => cancelDownload(item.id)}
                          className="px-2 py-0.5 text-[10px] rounded-md font-semibold text-rose-400 hover:bg-rose-500/20 transition cursor-pointer"
                          title="Cancel download"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Progress Bar & Indicators */}
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1 font-mono tabular-nums">
                      <span className="text-slate-400">
                        {isDone ? (
                          <span className="text-emerald-400 font-bold inline-flex items-center gap-1">
                            <CheckCircle className="w-3 h-3" /> Download Completed!
                          </span>
                        ) : isErr ? (
                          <span className="text-rose-400 inline-flex items-center gap-1">
                            <AlertCircle className="w-3 h-3" /> {item.errorMsg || 'Failed'}
                          </span>
                        ) : (
                          `${item.transferredMB} MB / ${item.totalMB} MB`
                        )}
                      </span>
                      <span className={isDone ? 'text-emerald-400 font-black' : 'text-blue-400 font-black'}>
                        {item.progress}%
                      </span>
                    </div>

                    {/* Animated Progress Track */}
                    <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden relative border border-white/5">
                      <div
                        className={`h-full transition-all duration-300 ease-out rounded-full relative ${
                          isDone
                            ? 'bg-gradient-to-r from-emerald-500 to-teal-400 shadow-[0_0_12px_rgba(16,185,129,0.7)]'
                            : isErr
                            ? 'bg-rose-500'
                            : 'bg-gradient-to-r from-blue-600 via-sky-500 to-cyan-400 shadow-[0_0_12px_rgba(56,189,248,0.7)]'
                        }`}
                        style={{ width: `${item.progress}%` }}
                      >
                        {!isDone && !isErr && (
                          <div className="absolute inset-0 bg-white/20 animate-pulse" />
                        )}
                      </div>
                    </div>
                  </div>

                  {isDone && (
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[10px] text-emerald-400/90 font-medium flex items-center gap-1">
                        <Sparkles className="w-3 h-3" /> Saved as {item.fileName}
                      </span>
                      <button
                        onClick={() => dismissDownload(item.id)}
                        className="text-[10px] font-bold text-slate-300 hover:text-white px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 transition cursor-pointer"
                      >
                        Done
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
};
