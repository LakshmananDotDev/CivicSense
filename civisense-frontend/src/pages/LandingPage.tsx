import React from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { Activity, ArrowRight, ShieldCheck, Zap, BrainCircuit, BarChart3 } from 'lucide-react';
import { Badge } from '../components/ui/badge';

export function LandingPage() {
  return (
    <div className="flex flex-col min-h-full">
      {/* Hero Section */}
      <section className="bg-white border-b overflow-hidden relative">
        <div className="absolute inset-0 bg-slate-50/50 backdrop-blur-3xl z-0" />
        <div className="container mx-auto px-4 py-24 md:py-32 relative z-10 text-center max-w-4xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-50 text-teal-700 text-sm font-medium mb-8 border border-teal-100">
            <Activity className="h-4 w-4" />
            <span>Civic Tech Research Prototype</span>
          </div>
          <h1 className="text-5xl md:text-6xl font-extrabold text-slate-900 tracking-tight mb-6 leading-tight">
            Prioritizing urban infrastructure with <span className="text-transparent bg-clip-text bg-gradient-to-r from-(--color-civic-teal) to-teal-400">Explainable AI</span>
          </h1>
          <p className="text-xl text-slate-600 mb-10 max-w-2xl mx-auto leading-relaxed">
            CiviSense combines machine learning and Large Language Models to rapidly analyze, prioritize, and explain municipal complaints—bringing transparency to civic action.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Button size="lg" className="w-full sm:w-auto h-12 px-8 text-base shadow-lg shadow-teal-900/20" asChild>
              <Link to="/register">
                Report an Issue <ArrowRight className="ml-2 h-5 w-5" />
              </Link>
            </Button>
            <Button size="lg" variant="outline" className="w-full sm:w-auto h-12 px-8 text-base bg-white" asChild>
              <Link to="/login">Officer Login</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* How it Works */}
      <section className="py-24 bg-slate-50">
        <div className="container mx-auto px-4">
          <div className="text-center mb-16">
            <h2 className="text-3xl font-bold text-slate-900 mb-4">How CiviSense Works</h2>
            <p className="text-lg text-slate-600 max-w-2xl mx-auto">From citizen report to municipal action in three transparent steps.</p>
          </div>
          
          <div className="grid md:grid-cols-3 gap-8 max-w-5xl mx-auto">
            <Card className="border-none shadow-md bg-white">
              <CardContent className="pt-8 text-center flex flex-col items-center">
                <div className="h-16 w-16 rounded-full bg-blue-100 flex items-center justify-center mb-6 text-blue-600">
                  <Zap className="h-8 w-8" />
                </div>
                <h3 className="text-xl font-bold mb-3">1. Report</h3>
                <p className="text-slate-600">Citizens submit local infrastructure issues via a simple, mobile-friendly interface.</p>
              </CardContent>
            </Card>
            
            <Card className="border-none shadow-md bg-white relative">
              <div className="hidden md:block absolute top-1/2 -left-4 w-8 border-t-2 border-dashed border-slate-300 z-0"></div>
              <CardContent className="pt-8 text-center flex flex-col items-center relative z-10">
                <div className="h-16 w-16 rounded-full bg-teal-100 flex items-center justify-center mb-6 text-(--color-civic-teal)">
                  <BrainCircuit className="h-8 w-8" />
                </div>
                <h3 className="text-xl font-bold mb-3">2. AI Analysis</h3>
                <p className="text-slate-600">Machine learning assesses impact, while an LLM retrieves relevant civic policies to prioritize the issue.</p>
              </CardContent>
            </Card>
            
            <Card className="border-none shadow-md bg-white relative">
              <div className="hidden md:block absolute top-1/2 -left-4 w-8 border-t-2 border-dashed border-slate-300 z-0"></div>
              <CardContent className="pt-8 text-center flex flex-col items-center relative z-10">
                <div className="h-16 w-16 rounded-full bg-amber-100 flex items-center justify-center mb-6 text-amber-600">
                  <ShieldCheck className="h-8 w-8" />
                </div>
                <h3 className="text-xl font-bold mb-3">3. Human Review</h3>
                <p className="text-slate-600">Civic officers review the AI's transparent reasoning, making the final call to schedule repairs.</p>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* Why Explainable AI Section */}
      <section className="py-24 bg-slate-900 text-white border-y border-slate-800">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            <div>
              <h2 className="text-3xl font-bold mb-6">Why Explainable AI?</h2>
              <p className="text-slate-300 text-lg mb-6 leading-relaxed">
                Black-box algorithms are unacceptable in public governance. When an AI suggests prioritizing a pothole over a broken streetlight, officials and citizens need to know <em>why</em>.
              </p>
              <ul className="space-y-4 mb-8">
                <li className="flex items-start gap-3">
                  <div className="mt-1 rounded-full bg-teal-900/50 p-1 text-teal-400"><BarChart3 className="h-4 w-4" /></div>
                  <span className="text-slate-300"><strong>SHAP Values:</strong> See exactly which demographic or geospatial factors influenced the ML severity score.</span>
                </li>
                <li className="flex items-start gap-3">
                  <div className="mt-1 rounded-full bg-teal-900/50 p-1 text-teal-400"><BrainCircuit className="h-4 w-4" /></div>
                  <span className="text-slate-300"><strong>LLM Rationale:</strong> Read plain-English explanations grounding the priority in actual municipal policy via RAG.</span>
                </li>
                <li className="flex items-start gap-3">
                  <div className="mt-1 rounded-full bg-teal-900/50 p-1 text-teal-400"><ShieldCheck className="h-4 w-4" /></div>
                  <span className="text-slate-300"><strong>Human in the Loop:</strong> Officers maintain full authority to override AI recommendations with a documented reason.</span>
                </li>
              </ul>
            </div>
            
            {/* Mock Explanation Card */}
            <div className="bg-slate-800 rounded-xl p-6 border border-slate-700 shadow-2xl relative">
              <div className="absolute -top-4 -right-4 bg-teal-500 text-white text-xs font-bold px-3 py-1 rounded-full shadow-lg transform rotate-3">
                Officer View
              </div>
              <div className="flex justify-between items-start mb-6 border-b border-slate-700 pb-4">
                <div>
                  <h4 className="font-semibold text-lg">Large Pothole on Main St.</h4>
                  <p className="text-sm text-slate-400">Anna Nagar Ward</p>
                </div>
                <Badge variant="priorityHigh">HIGH PRIORITY</Badge>
              </div>
              
              <div className="space-y-4">
                <div>
                  <p className="text-xs uppercase text-slate-400 font-semibold mb-2 tracking-wider">AI Rationale</p>
                  <p className="text-sm text-slate-200 bg-slate-900/50 p-4 rounded-md border border-slate-700 leading-relaxed italic">
                    "This pothole is located in a high-density transit corridor with 3 nearby schools. According to the Civic Maintenance Act 2024 (Section 4.1), arterial road defects near educational zones must be fast-tracked to prevent severe traffic bottlenecks."
                  </p>
                </div>
                
                <div className="pt-4 flex gap-3">
                  <Button className="w-full bg-teal-600 hover:bg-teal-700 text-white border-0">Accept Recommendation</Button>
                  <Button variant="outline" className="w-full border-slate-600 text-slate-300 hover:bg-slate-700 hover:text-white">Override</Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
