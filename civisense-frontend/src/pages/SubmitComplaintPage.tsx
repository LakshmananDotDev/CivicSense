import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, useMapEvents, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { api } from '../lib/api';
import { WARD_CENTRES, CHENNAI, nearestWardName } from '../lib/wards';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Textarea } from '../components/ui/textarea';
import { Label } from '../components/ui/label';
import { Select } from '../components/ui/select';
import { Card, CardContent, CardFooter } from '../components/ui/card';
import {
  AlertTriangle, Droplets, Trash2, Lightbulb, MapPin, CheckCircle2, Camera, X, LocateFixed, Phone, ShieldAlert, Loader2,
} from 'lucide-react';

const CATEGORIES = [
  {
    id: 'POTHOLE', label: 'Pothole / Road Damage', icon: AlertTriangle,
    placeholder: 'e.g. Pothole about 2 feet wide in the middle lane. Two-wheelers are swerving into oncoming traffic.',
  },
  {
    id: 'WATER_LEAKAGE', label: 'Water Leak / Drainage', icon: Droplets,
    placeholder: 'e.g. Pipe burst near the junction, clean water flowing onto the road since morning and entering houses.',
  },
  {
    id: 'GARBAGE', label: 'Uncollected Garbage', icon: Trash2,
    placeholder: 'e.g. Garbage bin overflowing for 4 days, waste spread on the footpath, strong smell.',
  },
  {
    id: 'STREETLIGHT', label: 'Streetlight Not Working', icon: Lightbulb,
    placeholder: 'e.g. 3 streetlights out on the stretch between the bus stop and the temple. Very dark after 7 pm.',
  },
  {
    id: 'OTHER', label: 'Other Public Issue', icon: MapPin,
    placeholder: 'e.g. Fallen tree blocking half the road, open manhole, stray animals, broken footpath...',
  },
];

const AFFECTED = [
  { id: 'CHILDREN_SCHOOL', label: 'Children / school nearby' },
  { id: 'ELDERLY_DISABLED', label: 'Elderly or disabled people' },
  { id: 'HOSPITAL_AMBULANCE', label: 'Hospital / ambulance route' },
  { id: 'PEDESTRIANS', label: 'Pedestrians' },
  { id: 'TRAFFIC', label: 'Vehicles / traffic' },
  { id: 'HOMES', label: 'Homes' },
  { id: 'BUSINESSES', label: 'Shops / businesses' },
];

const SINCE = [
  { id: 'TODAY', label: 'Today' },
  { id: 'FEW_DAYS', label: '1-3 days' },
  { id: 'WEEK', label: 'About a week' },
  { id: 'MONTH', label: 'About a month' },
  { id: 'LONGER', label: 'More than a month' },
];

const MIN_DESCRIPTION = 15;
const MAX_DESCRIPTION = 2000;

interface Ward { id: string; name: string }

interface FormState {
  category: string;
  description: string;
  wardId: string;
  landmark: string;
  latitude: number | null;
  longitude: number | null;
  immediateDanger: boolean | null;
  affectedGroups: string[];
  issueSince: string;
  contactPhone: string;
  photoData: string;
}

const EMPTY_FORM: FormState = {
  category: '', description: '', wardId: '', landmark: '', latitude: null, longitude: null,
  immediateDanger: null, affectedGroups: [], issueSince: '', contactPhone: '', photoData: '',
};

const pinIcon = L.divIcon({
  className: 'civisense-pin',
  html: '<div style="background:var(--color-accent);width:22px;height:22px;border-radius:50%;border:3px solid white;box-shadow:0 2px 6px rgba(0,0,0,.4)"></div>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

/** Shrinks a photo to at most 1280 px on its long side and re-encodes it as JPEG. */
function resizeImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the photo.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('That file is not an image we can read.'));
      img.onload = () => {
        const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
        let quality = 0.8;
        let data = canvas.toDataURL('image/jpeg', quality);
        while (data.length > 650_000 && quality > 0.3) {
          quality -= 0.15;
          data = canvas.toDataURL('image/jpeg', quality);
        }
        if (data.length > 650_000) reject(new Error('Photo is too large even after compressing. Try a smaller one.'));
        else resolve(data);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

function ClickToPin({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

function FlyTo({ target }: { target: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo(target, Math.max(map.getZoom(), 15), { duration: 0.6 });
  }, [target, map]);
  return null;
}

function Section({ n, title, hint, children, error }: { n: number; title: string; hint?: string; children: React.ReactNode; error?: string }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="flex items-center gap-2.5 text-[17px] font-semibold text-slate-900">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[12px] font-semibold text-slate-50">{n}</span>
          {title}
        </h2>
        {hint && <p className="text-[13px] text-slate-500 mt-1 ml-[34px]">{hint}</p>}
      </div>
      {children}
      {error && <p className="text-[13px] text-high-text">{error}</p>}
    </section>
  );
}

export function SubmitComplaintPage() {
  const [wards, setWards] = useState<Ward[]>([]);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [locating, setLocating] = useState(false);
  const [flyTarget, setFlyTarget] = useState<[number, number] | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [submitted, setSubmitted] = useState<{ id: string; form: FormState } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    api.get<Ward[]>('/public/wards')
      .then((res) => setWards(res.data))
      .catch(() => setErrors((e) => ({ ...e, wardId: 'Could not load the ward list. Refresh the page to try again.' })));
  }, []);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => {
      if (!e[key as string]) return e;
      const { [key as string]: _removed, ...rest } = e;
      return rest;
    });
  };

  const selectedCategory = CATEGORIES.find((c) => c.id === form.category);
  const selectedWard = wards.find((w) => w.id === form.wardId);

  const placePin = (lat: number, lng: number, fly = false) => {
    setForm((f) => {
      const next = { ...f, latitude: lat, longitude: lng };
      // Suggest the ward from the pin, but never overwrite a ward the citizen already chose.
      if (!f.wardId) {
        const name = nearestWardName(lat, lng);
        const match = name && wards.find((w) => w.name === name);
        if (match) next.wardId = match.id;
      }
      return next;
    });
    setErrors((e) => {
      const { location: _l, wardId: _w, ...rest } = e;
      return rest;
    });
    if (fly) setFlyTarget([lat, lng]);
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      setErrors((e) => ({ ...e, location: 'Your browser cannot share its location. Tap the map instead.' }));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        placePin(pos.coords.latitude, pos.coords.longitude, true);
      },
      (err) => {
        setLocating(false);
        setErrors((e) => ({
          ...e,
          location: err.code === err.PERMISSION_DENIED
            ? 'Location permission was denied. Tap the map to mark the spot instead.'
            : 'Could not get your location. Tap the map to mark the spot instead.',
        }));
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const onWardChange = (wardId: string) => {
    update('wardId', wardId);
    const ward = wards.find((w) => w.id === wardId);
    if (ward && form.latitude == null && WARD_CENTRES[ward.name]) setFlyTarget(WARD_CENTRES[ward.name]);
  };

  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    setPhotoBusy(true);
    try {
      update('photoData', await resizeImage(file));
    } catch (err) {
      setErrors((e) => ({ ...e, photoData: (err as Error).message }));
    } finally {
      setPhotoBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const toggleAffected = (id: string) => {
    update('affectedGroups', form.affectedGroups.includes(id)
      ? form.affectedGroups.filter((g) => g !== id)
      : [...form.affectedGroups, id]);
  };

  const validate = (): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!form.category) e.category = 'Choose the type of issue.';
    const len = form.description.trim().length;
    if (len < MIN_DESCRIPTION) e.description = `Please describe the problem in at least ${MIN_DESCRIPTION} characters.`;
    if (len > MAX_DESCRIPTION) e.description = `Please keep the description under ${MAX_DESCRIPTION} characters.`;
    if (!form.wardId) e.wardId = 'Choose the ward, or drop a pin on the map.';
    if (!form.landmark.trim() && form.latitude == null) {
      e.location = 'Add a street or landmark, or mark the spot on the map, so the crew can find it.';
    }
    if (form.immediateDanger == null) e.immediateDanger = 'Please answer this question.';
    if (form.contactPhone && !/^[+0-9 ()-]{7,20}$/.test(form.contactPhone)) e.contactPhone = 'Enter a valid phone number, or leave it empty.';
    return e;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) {
      document.getElementById(`field-${Object.keys(found)[0]}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setIsSubmitting(true);
    try {
      const payload = {
        category: form.category,
        description: form.description.trim(),
        wardId: form.wardId,
        latitude: form.latitude,
        longitude: form.longitude,
        landmark: form.landmark.trim() || null,
        immediateDanger: form.immediateDanger,
        affectedGroups: form.affectedGroups,
        issueSince: form.issueSince || null,
        contactPhone: form.contactPhone.trim() || null,
        photoData: form.photoData || null,
      };
      const response = await api.post('/complaints', payload);
      setSubmitted({ id: response.data.id, form });
      window.scrollTo({ top: 0 });
    } catch (err: any) {
      const data = err?.response?.data;
      if (data && typeof data === 'object' && !data.message) {
        setErrors(data); // field -> message from the backend's validation
      } else {
        setErrors({ form: data?.message || 'Could not submit the report. Check your connection and try again.' });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (submitted) {
    const s = submitted.form;
    return (
      <div className="mx-auto max-w-2xl px-5 py-16 animate-fade-up">
        <Card className="rounded-3xl py-12">
          <CardContent className="flex flex-col items-center text-center">
            <div className="h-20 w-20 bg-low/12 text-low-text rounded-full flex items-center justify-center mb-6">
              <CheckCircle2 className="h-10 w-10" />
            </div>
            <h2 className="text-[32px] font-semibold tracking-[-0.03em] text-slate-900 mb-2">Report submitted</h2>
            <p className="text-slate-600 mb-2">Thank you for helping improve your city.</p>
            <p className="text-[13px] text-slate-600 mb-6 font-mono bg-slate-100 px-4 py-1.5 rounded-full">Reference: {submitted.id.slice(0, 8).toUpperCase()}</p>

            <div className="w-full max-w-md text-left text-[15px] bg-surface rounded-2xl shadow-sm divide-y divide-slate-200/70 mb-6">
              <SummaryRow label="Issue" value={CATEGORIES.find((c) => c.id === s.category)?.label} />
              <SummaryRow label="Ward" value={wards.find((w) => w.id === s.wardId)?.name} />
              <SummaryRow label="Location" value={s.landmark || (s.latitude != null ? 'Pinned on map' : undefined)} />
              <SummaryRow label="Danger now" value={s.immediateDanger ? 'Yes' : 'No'} />
              <SummaryRow label="Photo" value={s.photoData ? 'Attached' : 'None'} />
            </div>

            <div className="bg-accent/10 rounded-2xl p-5 max-w-md w-full mb-8 text-left">
              <h3 className="font-semibold text-accent-text mb-2">What happens next?</h3>
              <ol className="list-decimal list-inside text-sm text-accent-text space-y-1.5">
                <li>Our AI assesses how urgent the report is, usually within a minute.</li>
                <li>A ward officer reviews it and decides on the response.</li>
                <li>You can follow its status under My Complaints.</li>
              </ol>
            </div>

            <div className="flex gap-3">
              <Button onClick={() => { setSubmitted(null); setForm(EMPTY_FORM); setErrors({}); }} variant="outline">Report another issue</Button>
              <Button onClick={() => navigate('/my-complaints')}>View my complaints</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const descLen = form.description.trim().length;
  const pin: [number, number] | null = form.latitude != null && form.longitude != null ? [form.latitude, form.longitude] : null;

  return (
    <div className="mx-auto max-w-3xl px-5 py-12">
      <div className="mb-8 animate-fade-up">
        <h1 className="page-title">Report an Issue</h1>
        <p className="page-subtitle">A clear location, a photo and a few details help the ward team fix it faster.</p>
      </div>

      <div className="mb-6 rounded-2xl bg-high/[0.07] px-5 py-4 text-[13px] leading-relaxed text-high-text flex gap-3">
        <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5 text-high" />
        <div>
          <span className="font-semibold">Life in danger right now? Call first.</span> Emergency <b>112</b> · Fire <b>101</b> · Ambulance <b>108</b>.
          {' '}This form is for the city's repair teams and is not monitored round the clock.
        </div>
      </div>

      <Card className="rounded-3xl">
        <form onSubmit={handleSubmit} noValidate>
          <CardContent className="p-6 sm:p-8 space-y-9">

            <div id="field-category">
              <Section n={1} title="What kind of issue is it?" error={errors.category}>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {CATEGORIES.map((cat) => {
                    const Icon = cat.icon;
                    const isSelected = form.category === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => update('category', cat.id)}
                        className={`flex flex-col items-center justify-center p-4 rounded-2xl border transition-all duration-200 active:scale-[0.98] ${
                          isSelected
                            ? 'border-(--color-accent) bg-accent/10 text-(--color-accent) ring-2 ring-(--color-accent)'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className={`h-7 w-7 mb-2 ${isSelected ? 'text-(--color-accent)' : 'text-slate-400'}`} />
                        <span className="text-[13px] font-medium text-center">{cat.label}</span>
                      </button>
                    );
                  })}
                </div>
              </Section>
            </div>

            <hr className="border-slate-100" />

            <div id="field-description">
              <Section n={2} title="Describe the problem" hint="What is it, how big is it, and what is it causing?" error={errors.description}>
                <Textarea
                  id="description"
                  rows={4}
                  maxLength={MAX_DESCRIPTION}
                  placeholder={selectedCategory?.placeholder ?? 'Choose an issue type above, then describe what you see.'}
                  value={form.description}
                  onChange={(e) => update('description', e.target.value)}
                />
                <div className={`text-xs text-right ${descLen > 0 && descLen < MIN_DESCRIPTION ? 'text-medium-text' : 'text-slate-400'}`}>
                  {descLen < MIN_DESCRIPTION ? `${MIN_DESCRIPTION - descLen} more characters needed` : `${descLen}/${MAX_DESCRIPTION}`}
                </div>
              </Section>
            </div>

            <hr className="border-slate-100" />

            <div id="field-wardId">
              <Section n={3} title="Where is it?" hint="Choose the ward, add a landmark, and tap the map to mark the exact spot." error={errors.wardId}>
                <div className="grid md:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="ward">Ward</Label>
                    <Select id="ward" value={form.wardId} onChange={(e) => onWardChange(e.target.value)}>
                      <option value="" disabled>Select a ward</option>
                      {wards.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                    </Select>
                  </div>
                  <div className="space-y-1.5" id="field-location">
                    <Label htmlFor="landmark">Street and nearest landmark</Label>
                    <Input
                      id="landmark"
                      maxLength={255}
                      placeholder="e.g. 2nd Avenue, opposite KCS school"
                      value={form.landmark}
                      onChange={(e) => { update('landmark', e.target.value); setErrors(({ location: _l, ...rest }) => rest); }}
                    />
                  </div>
                </div>

                <div className="rounded-2xl border overflow-hidden">
                  <div className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-2 text-sm border-b">
                    <span className="text-slate-600 truncate">
                      {pin ? `Pinned at ${pin[0].toFixed(5)}, ${pin[1].toFixed(5)}` : 'Tap the map to mark the spot (optional but very helpful)'}
                    </span>
                    <div className="flex gap-2 shrink-0">
                      {pin && (
                        <button type="button" className="text-slate-500 hover:text-slate-900" onClick={() => setForm((f) => ({ ...f, latitude: null, longitude: null }))}>
                          Clear
                        </button>
                      )}
                      <button type="button" onClick={useMyLocation} disabled={locating}
                        className="inline-flex items-center gap-1 font-medium text-(--color-accent) hover:underline disabled:opacity-60">
                        {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
                        Use my location
                      </button>
                    </div>
                  </div>
                  <div className="h-64 z-0 relative">
                    <MapContainer center={CHENNAI} zoom={12} style={{ height: '100%', width: '100%' }} className="z-0">
                      <TileLayer
                        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                      />
                      <ClickToPin onPick={(lat, lng) => placePin(lat, lng)} />
                      <FlyTo target={flyTarget} />
                      {pin && <Marker position={pin} icon={pinIcon} />}
                    </MapContainer>
                  </div>
                </div>
                {errors.location && <p className="text-sm text-high">{errors.location}</p>}
                {pin && selectedWard && nearestWardName(pin[0], pin[1]) && nearestWardName(pin[0], pin[1]) !== selectedWard.name && (
                  <p className="text-sm text-medium-text">The pin looks closer to {nearestWardName(pin[0], pin[1])} than {selectedWard.name}. Please check the ward.</p>
                )}
              </Section>
            </div>

            <hr className="border-slate-100" />

            <div id="field-immediateDanger">
              <Section n={4} title="Could someone get hurt right now?" hint="For example: live wires, a deep open hole, a fallen tree on the road, flooding, a dangerous animal." error={errors.immediateDanger}>
                <div className="flex gap-3">
                  {[{ v: true, label: 'Yes, there is a risk now' }, { v: false, label: 'No' }].map((o) => (
                    <button
                      key={String(o.v)}
                      type="button"
                      aria-pressed={form.immediateDanger === o.v}
                      onClick={() => update('immediateDanger', o.v)}
                      className={`h-10 px-5 rounded-full border text-[15px] font-medium transition-all active:scale-[0.97] ${
                        form.immediateDanger === o.v
                          ? o.v ? 'bg-high border-high text-surface' : 'bg-slate-900 border-slate-900 text-slate-50'
                          : 'bg-surface border-slate-300 text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
                {form.immediateDanger && (
                  <div className="rounded-xl bg-high/[0.07] p-4 text-[13px] text-high-text">
                    If anyone is hurt or in danger, call <b>112</b> now. Your report will also be flagged as urgent for the ward officer.
                  </div>
                )}
              </Section>
            </div>

            <hr className="border-slate-100" />

            <Section n={5} title="Who does it affect?" hint="Select all that apply.">
              <div className="flex flex-wrap gap-2">
                {AFFECTED.map((a) => {
                  const on = form.affectedGroups.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleAffected(a.id)}
                      className={`h-9 px-4 rounded-full border text-[13px] font-medium transition-all active:scale-[0.97] ${on ? 'bg-(--color-accent) border-(--color-accent) text-accent-fg' : 'bg-surface border-slate-300 text-slate-700 hover:border-slate-400'}`}
                    >
                      {on ? '✓ ' : ''}{a.label}
                    </button>
                  );
                })}
              </div>
            </Section>

            <hr className="border-slate-100" />

            <Section n={6} title="How long has it been like this?">
              <div className="flex flex-wrap gap-2">
                {SINCE.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={form.issueSince === o.id}
                    onClick={() => update('issueSince', form.issueSince === o.id ? '' : o.id)}
                    className={`h-9 px-4 rounded-full border text-[13px] font-medium transition-all active:scale-[0.97] ${form.issueSince === o.id ? 'bg-slate-900 border-slate-900 text-slate-50' : 'bg-surface border-slate-300 text-slate-700 hover:border-slate-400'}`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </Section>

            <hr className="border-slate-100" />

            <div id="field-photoData">
              <Section n={7} title="Add a photo" hint="Optional. A clear photo helps the team judge the problem before they arrive." error={errors.photoData}>
                {form.photoData ? (
                  <div className="relative inline-block">
                    <img src={form.photoData} alt="Your photo of the issue" className="max-h-56 rounded-2xl" />
                    <button
                      type="button"
                      onClick={() => update('photoData', '')}
                      className="absolute -top-2 -right-2 h-7 w-7 rounded-full bg-slate-900 text-slate-50 flex items-center justify-center shadow"
                      aria-label="Remove photo"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInput.current?.click()}
                    disabled={photoBusy}
                    className="w-full border-2 border-dashed border-slate-300 rounded-2xl py-10 flex flex-col items-center gap-2 text-slate-500 bg-slate-50 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                  >
                    {photoBusy ? <Loader2 className="h-7 w-7 animate-spin" /> : <Camera className="h-7 w-7" />}
                    <span className="text-sm font-medium">{photoBusy ? 'Preparing photo...' : 'Take or choose a photo'}</span>
                    <span className="text-xs">JPEG, PNG or WebP</span>
                  </button>
                )}
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => onPhoto(e.target.files?.[0])}
                />
              </Section>
            </div>

            <hr className="border-slate-100" />

            <div id="field-contactPhone">
              <Section n={8} title="Phone number for follow-up" hint="Optional. Only the ward officer handling your report can see it." error={errors.contactPhone}>
                <div className="relative max-w-xs">
                  <Phone className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    type="tel"
                    inputMode="tel"
                    className="pl-9"
                    placeholder="e.g. 98765 43210"
                    maxLength={20}
                    value={form.contactPhone}
                    onChange={(e) => update('contactPhone', e.target.value)}
                  />
                </div>
              </Section>
            </div>

            {errors.form && (
              <div role="alert" className="rounded-xl bg-high/[0.07] px-4 py-3 text-[13px] text-high-text">{errors.form}</div>
            )}
          </CardContent>

          <CardFooter className="bg-slate-50/80 px-6 sm:px-8 py-5 flex flex-wrap items-center justify-between gap-3 rounded-b-3xl border-t border-slate-200/70">
            <p className="text-xs text-slate-500">Fields 1-4 are required.</p>
            <Button type="submit" size="lg" className="px-8" disabled={isSubmitting || photoBusy}>
              {isSubmitting ? 'Submitting...' : 'Submit report'}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value?: string }) {
  return (
    <div className="flex justify-between gap-4 px-5 py-3">
      <span className="text-slate-500">{label}</span>
      <span className="font-medium text-slate-900 text-right">{value || '-'}</span>
    </div>
  );
}
