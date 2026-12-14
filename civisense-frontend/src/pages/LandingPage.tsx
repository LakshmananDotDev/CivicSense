import React from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { useAuth } from '../context/AuthContext';
import {
  ArrowRight, BarChart3, BrainCircuit, ChevronRight, FileText, MapPin, ShieldCheck, Siren, Smartphone, Zap,
} from 'lucide-react';

function ProductPreview() {
  return (
    <div className="relative mx-auto max-w-3xl">
      <div className="absolute -inset-x-10 -top-10 -bottom-6 bg-[radial-gradient(60%_60%_at_50%_40%,rgb(212_160_23/0.16),transparent)] blur-2xl" />
      <div className="relative rounded-[28px] border border-slate-900/[0.06] bg-surface p-2 shadow-2xl">
        <div className="rounded-[22px] bg-slate-50 p-5 sm:p-7 text-left">
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-high text-[12px] font-semibold text-surface">1</span>
              <span className="eyebrow">Act on this first</span>
            </div>
            <Badge variant="priorityHigh">High priority</Badge>
          </div>
          <h3 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em]">Live wire hanging over the footpath</h3>
          <p className="mt-1 flex items-center gap-1 text-[13px] text-slate-500">
            <MapPin className="h-3.5 w-3.5" /> T Nagar · Near Panagal Park signal · reported 12 minutes ago
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_180px]">
            <div className="rounded-2xl bg-surface p-4 shadow-sm">
              <p className="eyebrow mb-1.5">Why it's ranked first</p>
              <p className="text-[15px] leading-relaxed text-slate-700">
                A snapped electric wire on a wet road is an immediate risk of electrocution for pedestrians.
                It should be isolated by the electricity board right away.
              </p>
            </div>
            <div className="rounded-2xl bg-surface p-4 shadow-sm">
              <p className="eyebrow mb-1.5">Impact score</p>
              <p className="text-4xl font-semibold tracking-[-0.03em]">97</p>
              <div className="mt-2 h-1.5 rounded-full bg-slate-100">
                <div className="h-1.5 w-[97%] rounded-full bg-high" />
              </div>
              <p className="mt-2 text-[12px] text-slate-500">Respond within 24 hours</p>
            </div>
          </div>
          <div className="mt-4 flex gap-2">
            <span className="inline-flex h-9 items-center rounded-full bg-(--color-accent) px-4 text-[13px] font-medium text-accent-fg">Accept & schedule</span>
            <span className="inline-flex h-9 items-center rounded-full bg-surface px-4 text-[13px] font-medium text-slate-900 shadow-sm">Override</span>
          </div>
        </div>
      </div>
    </div>
  );
}

const STEPS = [
  {
    icon: Smartphone, tint: 'bg-accent/10 text-accent', title: 'Report in a minute.',
    text: 'Citizens describe the problem, drop a pin and add a photo, from any phone, in English or Tanglish.',
  },
  {
    icon: BrainCircuit, tint: 'bg-gold/10 text-gold-text', title: 'Understood by AI.',
    text: 'The AI reads the report, checks it against municipal policy and past complaints, and explains its reasoning.',
  },
  {
    icon: ShieldCheck, tint: 'bg-low/12 text-low-text', title: 'Decided by people.',
    text: 'Ward officers see a ranked list, accept or override each recommendation, and every decision is logged.',
  },
];

const FEATURES = [
  { icon: Siren, title: 'Danger first', text: 'Live wires, open manholes and animal sightings jump straight to the top.' },
  { icon: FileText, title: 'Policy-grounded', text: 'Each recommendation cites the municipal policy it relies on.' },
  { icon: BarChart3, title: 'Transparent scores', text: 'See which factors raised or lowered every impact score.' },
  { icon: Zap, title: 'Seconds, not days', text: 'Reports are analysed and ranked moments after they arrive.' },
];

export function LandingPage() {
  const { user, isAuthenticated } = useAuth();
  const home = user?.role === 'OFFICER' ? '/dashboard' : user?.role === 'ADMIN' ? '/admin' : '/my-complaints';
  const reportHref = isAuthenticated && user?.role === 'CITIZEN' ? '/report' : '/register';
  const isStaff = isAuthenticated && user?.role !== 'CITIZEN';
  return (
    <div className="bg-surface">
      {/* Hero */}
      <section className="overflow-hidden">
        <div className="mx-auto max-w-5xl px-5 pt-20 pb-16 md:pt-28 text-center animate-fade-up">
          <p className="text-[17px] md:text-[19px] font-semibold text-(--color-accent)">CiviSense</p>
          <h1 className="mt-2 text-[44px] leading-[1.05] md:text-[80px] font-semibold tracking-[-0.045em] text-slate-900">
            Your city. Heard.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-[19px] md:text-[24px] leading-snug text-slate-500 tracking-[-0.015em]">
            Report a problem in your street. AI ranks it by real risk, and a ward officer acts on it, with every decision explained.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-6">
            {isStaff ? (
              <Button size="lg" asChild>
                <Link to={home}>Go to {user?.role === 'ADMIN' ? 'admin' : 'dashboard'}</Link>
              </Button>
            ) : (
              <>
                <Button size="lg" asChild>
                  <Link to={reportHref}>Report an Issue</Link>
                </Button>
                <Link to={isAuthenticated ? home : '/login'} className="group inline-flex items-center text-[17px] text-(--color-accent) hover:underline underline-offset-4">
                  {isAuthenticated ? 'View my reports' : 'Officer sign in'} <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </>
            )}
          </div>
        </div>
        <div className="px-5 pb-24 animate-fade-up [animation-delay:120ms]">
          <ProductPreview />
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="scroll-mt-16 bg-slate-50 py-24">
        <div className="mx-auto max-w-6xl px-5">
          <div className="max-w-2xl">
            <h2 className="text-[40px] md:text-[56px] leading-[1.05] font-semibold tracking-[-0.04em]">
              From street to solved.
              <span className="block text-slate-400">In three steps.</span>
            </h2>
          </div>
          <div className="mt-14 grid gap-5 md:grid-cols-3">
            {STEPS.map(({ icon: Icon, tint, title, text }, i) => (
              <div key={title} className="rounded-3xl bg-surface p-8 shadow-sm transition-transform duration-300 hover:-translate-y-1 hover:shadow-md">
                <div className="flex items-center justify-between">
                  <span className={`flex h-12 w-12 items-center justify-center rounded-2xl ${tint}`}>
                    <Icon className="h-6 w-6" />
                  </span>
                  <span className="text-[13px] font-medium text-slate-400">Step {i + 1}</span>
                </div>
                <h3 className="mt-8 text-[24px] font-semibold tracking-[-0.025em]">{title}</h3>
                <p className="mt-2 text-[17px] leading-relaxed text-slate-500">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Explainability */}
      <section className="bg-[#0f2236] py-24 text-white">
        <div className="mx-auto max-w-6xl px-5">
          <p className="text-[17px] font-semibold text-[#e8b93a]">Explainable by design</p>
          <h2 className="mt-2 max-w-3xl text-[40px] md:text-[56px] leading-[1.05] font-semibold tracking-[-0.04em] text-white">
            Every priority comes with a reason.
          </h2>
          <p className="mt-5 max-w-2xl text-[19px] leading-relaxed text-[#a9b9cb]">
            Black-box decisions have no place in public services. CiviSense shows officers and citizens exactly why a
            report was ranked where it was, and officers always make the final call.
          </p>
          <div className="mt-14 grid gap-px overflow-hidden rounded-3xl bg-[#e8b93a]/15 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="bg-[#132a42] p-7">
                <Icon className="h-6 w-6 text-[#e8b93a]" />
                <h3 className="mt-5 text-[19px] font-semibold text-white tracking-[-0.02em]">{title}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-[#a9b9cb]">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Closing call to action */}
      <section className="bg-surface py-24 text-center">
        <div className="mx-auto max-w-3xl px-5">
          <h2 className="text-[40px] md:text-[56px] leading-[1.05] font-semibold tracking-[-0.04em]">See something? Say something.</h2>
          <p className="mt-4 text-[19px] text-slate-500">It takes about a minute, and you can track it until it's fixed.</p>
          <div className="mt-8 flex justify-center">
            <Button size="lg" asChild>
              <Link to={isStaff ? home : reportHref}>
                {isStaff ? 'Open dashboard' : 'Get started'} <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
