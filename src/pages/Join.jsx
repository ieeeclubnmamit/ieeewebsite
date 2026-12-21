import React from 'react';
import Reveal from '../components/Reveal';
import JoinStepCards from '../components/JoinStepCards';
import WhyChooseGrid from '../components/WhyChooseGrid';

export default function Join({ onNavigate, onOpenAuth, authUser }) {
  return (
    <div className="relative min-h-screen pt-36 sm:pt-44 pb-24 overflow-hidden selection:bg-[#0090FF]/20 isolate z-10">
      {/* Background Ambient Glow */}
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-gradient-to-tr from-[#0090FF]/15 via-[#00B0F7]/10 to-transparent blur-[140px] pointer-events-none -z-10 rounded-full" />

      <div className="max-w-6xl mx-auto px-5 sm:px-8">
        {/* Header */}
        <Reveal>
          <div className="text-center max-w-3xl mx-auto mb-16">
            <p className="mb-6 font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-[#0090FF] dark:text-[#00B0F7]">
              [&nbsp;Membership drive 2026–2027&nbsp;]
            </p>
            <h1 className="hero-display mb-6 text-slate-900 dark:text-white" style={{ fontSize: 'clamp(2.9rem, 7vw, 5.8rem)' }}>
              Build your future with <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#0090FF] to-[#00B0F7] pr-[0.08em]">IEEE NMAMIT</span>
            </h1>
            <p className="text-base sm:text-lg text-slate-600 dark:text-zinc-400 font-normal leading-relaxed">
              Step into the world&apos;s largest technical professional community. Join our student branch to build projects, publish research, collaborate on hackathons, and accelerate your engineering journey.
            </p>
          </div>
        </Reveal>

        {/* Elevated 2-Step Journey Cards with Conductive Spine */}
        <JoinStepCards
          onNavigate={onNavigate}
          onOpenAuth={onOpenAuth}
          authUser={authUser}
        />

        {/* Differentiated 'Why Engineers Choose IEEE NMAMIT' 4-Card Grid */}
        <WhyChooseGrid />
      </div>
    </div>
  );
}
