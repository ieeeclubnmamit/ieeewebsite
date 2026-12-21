import React from 'react';
import { Github, Linkedin, Instagram, Twitter, Mail, Phone, MapPin } from 'lucide-react';
import { site } from '../data/site';
import GiantWordmark from './GiantWordmark';
import { MonoLabel, Crosshair } from './ds/Primitives';

const ICONS = { Instagram, Linkedin, Github, Twitter };

export default function Footer({ onNavigate }) {
  const links = [['home', 'Home'], ['about', 'About'], ['events', 'Events'], ['team', 'Core team'], ['join', 'Join us'], ['profile', 'Profile']];
  return (
    <footer className="ds-surface relative z-10 overflow-hidden border-t border-white/15 bg-ink pt-20 text-white">
      <Crosshair className="absolute right-10 top-10 hidden text-white/50 md:block" size={44} />
      <div className="mx-auto max-w-[1500px] px-6 md:px-10">
        <div className="grid gap-14 md:grid-cols-[1.6fr_1fr_1.3fr]">
          <div>
            <div className="flex h-[40px] w-[130px] items-center justify-center rounded-full bg-white shadow-sm">
              <img src="/images/ieee-nmamit-logo-lockup.png" alt="IEEE NMAMIT" className="h-[24px] w-auto object-contain" />
            </div>
            <p className="mt-6 max-w-sm text-[14px] leading-relaxed text-white/75">{site.tagline || 'Advancing Technology for Humanity.'}</p>
            <div className="mt-6 flex gap-3">
              {site.socials?.filter((s) => s.href && s.href !== '#').map((s) => {
                const I = ICONS[s.icon] || Github;
                return <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer" aria-label={s.label} className="grid h-10 w-10 place-items-center border border-white/25 text-white/85 transition-colors hover:border-electric hover:bg-electric hover:text-white"><I size={16} /></a>;
              })}
            </div>
          </div>
          <div>
            <MonoLabel className="text-sky">Navigate</MonoLabel>
            <ul className="mt-6 space-y-3">
              {links.map(([id, label]) => (
                <li key={id}><button type="button" onClick={() => onNavigate?.(id)} className="group inline-flex items-center gap-2 text-[14px] text-white/80 transition-colors hover:text-white"><span className="block h-px w-0 bg-sky transition-all duration-300 group-hover:w-4" />{label}</button></li>
              ))}
            </ul>
          </div>
          <div>
            <MonoLabel className="text-sky">Contact</MonoLabel>
            <ul className="mt-6 space-y-4 text-[14px] text-white/80">
              <li className="flex gap-3"><MapPin size={16} className="mt-0.5 shrink-0 text-sky" />{site.contact?.address || 'NMAM Institute of Technology, Nitte, Karkala Taluk, Karnataka - 574110'}</li>
              <li className="flex gap-3"><Mail size={16} className="mt-0.5 shrink-0 text-sky" /><a className="hover:text-white" href={`mailto:${site.contact?.email || 'ieee.nmamit@nitte.edu.in'}`}>{site.contact?.email || 'ieee.nmamit@nitte.edu.in'}</a></li>
              <li className="flex gap-3"><Phone size={16} className="mt-0.5 shrink-0 text-sky" />{site.contact?.phone || '+91 82582 81263'}</li>
            </ul>
          </div>
        </div>
        <div className="mt-16 flex flex-col justify-between gap-3 border-t border-white/15 pt-6 font-mono text-[11px] font-normal uppercase tracking-[0.12em] text-white/55 md:flex-row">
          <span>© {new Date().getFullYear()} IEEE NMAMIT Student Branch</span>
          <span>13.1831° N &nbsp; 74.9347° E</span>
        </div>
      </div>
      <GiantWordmark />
    </footer>
  );
}
