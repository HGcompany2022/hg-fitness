import { useState, useReducer, useEffect, useRef } from "react";
import {
  Leaf, ShoppingBag, ChefHat, User, Plus, Camera, Zap, Clock, Flame,
  ChevronRight, ChevronLeft, Check, X, AlertCircle, RefreshCw,
  Dumbbell, Apple, Star, Trash2, BookOpen, Home, Settings,
  TrendingUp, Award, Heart, Coffee
} from "lucide-react";

// ─── HELPERS ────────────────────────────────────────────────────────────────

async function callClaude(messages) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "claude-sonnet-4-20250514", max_tokens: 1000, messages }),
  });
  if (!response.ok) throw new Error("No se pudo conectar con Claude");
  const data = await response.json();
  return data.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
}

function parseClaudeJson(text) {
  const clean = text.replace(/```json/g, "").replace(/```/g, "").trim();
  try { return JSON.parse(clean); }
  catch { throw new Error("Claude no devolvió un JSON válido. Puedes reintentarlo."); }
}

function fileToBase64(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result.split(",")[1]);
    r.onerror = () => rej(new Error("No se pudo leer el archivo"));
    r.readAsDataURL(file);
  });
}

function mergePantryItems(existing, newItems) {
  const map = {};
  existing.forEach((i) => (map[i.name.toLowerCase()] = { ...i }));
  newItems.forEach((i) => {
    const key = i.name.toLowerCase();
    if (map[key]) map[key].quantity = (parseFloat(map[key].quantity) || 0) + (parseFloat(i.quantity) || 0);
    else map[key] = { ...i };
  });
  return Object.values(map);
}

function subtractPantryItems(pantry, usedItems) {
  const map = {};
  pantry.forEach((i) => (map[i.name.toLowerCase()] = { ...i }));
  usedItems.forEach((i) => {
    const key = i.name.toLowerCase();
    if (map[key]) map[key].quantity = Math.max(0, (parseFloat(map[key].quantity) || 0) - (parseFloat(i.quantity) || 0));
  });
  return Object.values(map).filter((i) => i.quantity > 0);
}

async function saveState(key, value) {
  try { await window.storage?.set(key, JSON.stringify(value), false); } catch {}
}
async function loadState(key) {
  try {
    const r = await window.storage?.get(key, false);
    return r ? JSON.parse(r.value) : null;
  } catch { return null; }
}

// ─── REDUCER ────────────────────────────────────────────────────────────────

const initialState = {
  profile: null, pantry: [], recipeHistory: [], ticketHistory: [],
  loading: false, error: null,
};

function reducer(state, action) {
  switch (action.type) {
    case "SET_PROFILE": return { ...state, profile: action.payload };
    case "SET_PANTRY": return { ...state, pantry: action.payload };
    case "MERGE_PANTRY": return { ...state, pantry: mergePantryItems(state.pantry, action.payload) };
    case "SUBTRACT_PANTRY": return { ...state, pantry: subtractPantryItems(state.pantry, action.payload) };
    case "ADD_RECIPE": return { ...state, recipeHistory: [action.payload, ...state.recipeHistory].slice(0, 20) };
    case "ADD_TICKET": return { ...state, ticketHistory: [action.payload, ...state.ticketHistory].slice(0, 20) };
    case "SET_LOADING": return { ...state, loading: action.payload };
    case "SET_ERROR": return { ...state, error: action.payload };
    case "LOAD_ALL": return { ...state, ...action.payload };
    default: return state;
  }
}

// ─── CATEGORY COLORS ────────────────────────────────────────────────────────

const catColors = {
  proteina: "bg-[#f5e6d3] text-[#b85c2a]",
  carbohidrato: "bg-[#fef3c7] text-[#d97706]",
  verdura: "bg-[#d1fae5] text-[#065f46]",
  fruta: "bg-[#fce7f3] text-[#be185d]",
  lacteo: "bg-[#e0f2fe] text-[#0369a1]",
  grasa: "bg-[#f3e8ff] text-[#7c3aed]",
  otro: "bg-[#f1f5f9] text-[#64748b]",
};

const catIcons = {
  proteina: "🥩", carbohidrato: "🌾", verdura: "🥦", fruta: "🍎",
  lacteo: "🥛", grasa: "🥑", otro: "📦",
};

// ─── SUB-COMPONENTS ─────────────────────────────────────────────────────────

function LoadingPulse({ text = "Cargando..." }) {
  return (
    <div className="flex flex-col items-center gap-3 py-12">
      <div className="relative w-14 h-14">
        <div className="absolute inset-0 rounded-full bg-[#2d6a4f] opacity-20 animate-ping" />
        <div className="absolute inset-2 rounded-full bg-[#2d6a4f] opacity-40 animate-pulse" />
        <div className="absolute inset-4 rounded-full bg-[#2d6a4f]" />
      </div>
      <p className="text-[#4a7c59] font-medium text-sm">{text}</p>
    </div>
  );
}

function EmptyState({ icon, title, desc }) {
  return (
    <div className="flex flex-col items-center gap-3 py-14 px-6 text-center">
      <svg width="80" height="80" viewBox="0 0 80 80" fill="none">
        <circle cx="40" cy="40" r="38" fill="#f0faf4" stroke="#b7ddc8" strokeWidth="1.5"/>
        <text x="50%" y="54%" dominantBaseline="middle" textAnchor="middle" fontSize="28">{icon}</text>
      </svg>
      <p className="font-semibold text-[#1a4731] text-base">{title}</p>
      <p className="text-[#6b8f71] text-sm leading-relaxed max-w-[220px]">{desc}</p>
    </div>
  );
}

function ErrorBanner({ message, onRetry, onDismiss }) {
  return (
    <div className="mx-4 mt-3 bg-[#fff5f5] border border-[#fca5a5] rounded-2xl p-4 flex gap-3 items-start">
      <AlertCircle size={18} className="text-[#dc2626] mt-0.5 shrink-0" />
      <div className="flex-1">
        <p className="text-[#dc2626] text-sm font-medium">{message}</p>
        <div className="flex gap-2 mt-2">
          {onRetry && (
            <button onClick={onRetry} className="flex items-center gap-1 text-xs bg-[#dc2626] text-white px-3 py-1.5 rounded-xl font-medium">
              <RefreshCw size={12} /> Reintentar
            </button>
          )}
          <button onClick={onDismiss} className="text-xs text-[#dc2626] px-2 py-1.5 underline">Cerrar</button>
        </div>
      </div>
    </div>
  );
}

function Stepper({ current, total }) {
  return (
    <div className="flex items-center gap-1 justify-center">
      {Array.from({ length: total }).map((_, i) => (
        <div key={i} className={`h-1.5 rounded-full transition-all duration-300 ${i === current ? "w-6 bg-[#2d6a4f]" : i < current ? "w-3 bg-[#95d5b2]" : "w-3 bg-[#d8e8de]"}`} />
      ))}
    </div>
  );
}

function PantryCard({ item, onDelete }) {
  const col = catColors[item.category] || catColors.otro;
  const ico = catIcons[item.category] || "📦";
  return (
    <div className="bg-white rounded-2xl px-3.5 py-3 flex items-center gap-3 shadow-sm border border-[#edf4ef]">
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg shrink-0 ${col.split(" ")[0]}`}>{ico}</div>
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-[#1a4731] text-sm truncate capitalize">{item.name}</p>
        <span className={`text-xs font-medium px-1.5 py-0.5 rounded-lg ${col}`}>{item.category}</span>
      </div>
      <div className="text-right shrink-0">
        <p className="font-bold text-[#2d6a4f] text-sm">{parseFloat(item.quantity).toFixed(1)}</p>
        <p className="text-[#95a89b] text-xs">{item.unit}</p>
      </div>
      {onDelete && (
        <button onClick={() => onDelete(item)} className="w-7 h-7 rounded-xl bg-[#fff5f5] flex items-center justify-center ml-1">
          <Trash2 size={13} className="text-[#f87171]" />
        </button>
      )}
    </div>
  );
}

function MacroBadge({ label, value, unit, color }) {
  return (
    <div className={`flex flex-col items-center px-2.5 py-2 rounded-xl ${color}`}>
      <span className="text-xs font-medium opacity-70">{label}</span>
      <span className="font-bold text-sm">{value}{unit}</span>
    </div>
  );
}

function RecipeCard({ recipe, onCook }) {
  const [expanded, setExpanded] = useState(false);
  const [cooked, setCooked] = useState(false);
  return (
    <div className={`bg-white rounded-3xl overflow-hidden shadow-sm border transition-all duration-300 ${cooked ? "border-[#95d5b2] opacity-70" : "border-[#edf4ef]"}`}>
      <div className="p-4">
        <div className="flex items-start justify-between gap-2 mb-3">
          <h3 className="font-bold text-[#1a4731] text-base leading-tight">{recipe.titulo}</h3>
          {cooked && <div className="shrink-0 w-6 h-6 rounded-full bg-[#95d5b2] flex items-center justify-center"><Check size={13} className="text-[#065f46]" /></div>}
        </div>
        <div className="flex gap-3 mb-3 flex-wrap">
          <div className="flex items-center gap-1 text-xs text-[#6b8f71]"><Clock size={12}/>{recipe.tiempo_min} min</div>
          <div className={`text-xs px-2 py-0.5 rounded-lg font-medium ${recipe.dificultad === "fácil" ? "bg-[#d1fae5] text-[#065f46]" : recipe.dificultad === "media" ? "bg-[#fef3c7] text-[#92400e]" : "bg-[#fee2e2] text-[#991b1b]"}`}>{recipe.dificultad}</div>
        </div>
        <div className="grid grid-cols-4 gap-1.5 mb-3">
          <MacroBadge label="kcal" value={recipe.macros?.kcal} unit="" color="bg-[#fff7ed] text-[#c2410c]" />
          <MacroBadge label="prot" value={recipe.macros?.proteina_g} unit="g" color="bg-[#f0fdf4] text-[#15803d]" />
          <MacroBadge label="carbs" value={recipe.macros?.carbos_g} unit="g" color="bg-[#fffbeb] text-[#d97706]" />
          <MacroBadge label="grasa" value={recipe.macros?.grasas_g} unit="g" color="bg-[#faf5ff] text-[#7c3aed]" />
        </div>
        {recipe.encaje_objetivo && (
          <p className="text-xs text-[#4a7c59] bg-[#f0faf4] rounded-xl px-3 py-2 italic mb-3">✨ {recipe.encaje_objetivo}</p>
        )}
        <button onClick={() => setExpanded(!expanded)} className="flex items-center gap-1 text-xs text-[#2d6a4f] font-semibold">
          {expanded ? "Ver menos" : "Ver receta completa"} <ChevronRight size={13} className={`transition-transform ${expanded ? "rotate-90" : ""}`} />
        </button>
      </div>
      {expanded && (
        <div className="border-t border-[#edf4ef] p-4 space-y-4">
          {recipe.ingredientes_usados?.length > 0 && (
            <div>
              <p className="text-xs font-bold text-[#2d6a4f] uppercase tracking-wide mb-2">✅ En tu despensa</p>
              <div className="space-y-1">
                {recipe.ingredientes_usados.map((ing, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm text-[#3d5a47]">
                    <div className="w-1.5 h-1.5 rounded-full bg-[#52b788]" />
                    <span className="capitalize">{ing.name}</span><span className="text-[#95a89b] ml-auto">{ing.quantity} {ing.unit}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {recipe.ingredientes_faltan?.length > 0 && (
            <div>
              <p className="text-xs font-bold text-[#b85c2a] uppercase tracking-wide mb-2">🛒 Necesitas comprar</p>
              <div className="space-y-1">
                {recipe.ingredientes_faltan.map((ing, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm text-[#6b4226]">
                    <div className="w-1.5 h-1.5 rounded-full bg-[#f97316]" />
                    <span className="capitalize">{ing.name}</span><span className="text-[#95a89b] ml-auto">{ing.quantity} {ing.unit}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {recipe.pasos?.length > 0 && (
            <div>
              <p className="text-xs font-bold text-[#1a4731] uppercase tracking-wide mb-2">📋 Pasos</p>
              <div className="space-y-2">
                {recipe.pasos.map((paso, i) => (
                  <div key={i} className="flex gap-3 text-sm text-[#3d5a47]">
                    <span className="w-5 h-5 rounded-full bg-[#2d6a4f] text-white flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">{i+1}</span>
                    <span className="leading-relaxed">{paso}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {!cooked && (
            <button onClick={() => { setCooked(true); onCook(recipe); }}
              className="w-full py-3 bg-gradient-to-r from-[#2d6a4f] to-[#40916c] text-white rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 shadow-md shadow-[#2d6a4f]/20 active:scale-95 transition-transform">
              <Check size={16} /> Marcar como cocinada
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ─── ONBOARDING ─────────────────────────────────────────────────────────────

const STEPS = ["Bienvenida", "Básicos", "Entrenamiento", "Objetivos", "Restricciones"];

function OnboardingFlow({ onComplete }) {
  const [step, setStep] = useState(0);
  const [data, setData] = useState({
    name: "", age: "", weight: "", height: "", activityLevel: "", sleepHours: "", profession: "",
    trainType: "", trainFreq: "", trainDuration: "", trainTime: "",
    goals: [], goalNote: "",
    allergies: "", intolerances: [], prefs: [],
  });

  const set = (k, v) => setData(d => ({ ...d, [k]: v }));
  const toggleArr = (k, v) => setData(d => ({ ...d, [k]: d[k].includes(v) ? d[k].filter(x => x !== v) : [...d[k], v] }));

  const Chip = ({ label, active, onClick }) => (
    <button onClick={onClick} className={`px-3 py-2 rounded-xl text-sm font-medium transition-all border ${active ? "bg-[#2d6a4f] text-white border-[#2d6a4f] shadow-sm" : "bg-white text-[#3d5a47] border-[#d0e8d8]"}`}>{label}</button>
  );

  const InputField = ({ label, placeholder, value, onChange, type = "text" }) => (
    <div>
      <label className="block text-xs font-semibold text-[#4a7c59] mb-1.5 uppercase tracking-wide">{label}</label>
      <input type={type} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
        className="w-full px-4 py-3 rounded-2xl border border-[#d0e8d8] bg-[#f8fdf9] text-[#1a4731] text-sm focus:outline-none focus:border-[#2d6a4f] focus:ring-2 focus:ring-[#2d6a4f]/10 placeholder-[#a8c8b0]" />
    </div>
  );

  const canNext = () => {
    if (step === 1) return data.name && data.age && data.weight && data.height && data.activityLevel;
    if (step === 2) return data.trainType && data.trainFreq;
    if (step === 3) return data.goals.length > 0;
    return true;
  };

  const steps = [
    // Step 0: Welcome
    <div key={0} className="flex flex-col items-center text-center px-4 py-8 gap-5">
      <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-[#2d6a4f] to-[#52b788] flex items-center justify-center shadow-xl shadow-[#2d6a4f]/30">
        <Leaf size={36} className="text-white" />
      </div>
      <div>
        <h1 className="text-2xl font-black text-[#1a4731] mb-2">Bienvenido a HG Fitness</h1>
        <p className="text-[#6b8f71] text-sm leading-relaxed">Tu coach de nutrición personal con IA. Vamos a conocerte para darte recetas y guía que encajen exactamente contigo.</p>
      </div>
      <div className="grid grid-cols-3 gap-3 w-full mt-2">
        {[["🎯", "Metas claras"], ["🥗", "Recetas únicas"], ["📊", "Tu despensa"]].map(([ico, txt]) => (
          <div key={txt} className="bg-[#f0faf4] rounded-2xl px-2 py-3 flex flex-col items-center gap-1.5">
            <span className="text-2xl">{ico}</span>
            <span className="text-xs font-semibold text-[#2d6a4f] text-center">{txt}</span>
          </div>
        ))}
      </div>
    </div>,
    // Step 1: Basic data
    <div key={1} className="flex flex-col gap-4 px-4 py-2">
      <div>
        <h2 className="text-xl font-black text-[#1a4731]">Cuéntame sobre ti</h2>
        <p className="text-[#6b8f71] text-sm mt-1">Solo lo esencial. Esto me ayuda a personalizar todo para ti.</p>
      </div>
      <InputField label="Tu nombre" placeholder="Adalberto" value={data.name} onChange={v => set("name", v)} />
      <div className="grid grid-cols-3 gap-2">
        <InputField label="Edad" placeholder="35" value={data.age} onChange={v => set("age", v)} type="number" />
        <InputField label="Peso (kg)" placeholder="80" value={data.weight} onChange={v => set("weight", v)} type="number" />
        <InputField label="Altura (cm)" placeholder="175" value={data.height} onChange={v => set("height", v)} type="number" />
      </div>
      <div>
        <label className="block text-xs font-semibold text-[#4a7c59] mb-2 uppercase tracking-wide">Nivel de actividad</label>
        <div className="grid grid-cols-2 gap-2">
          {["Sedentario", "Ligero", "Moderado", "Intenso"].map(l => (
            <Chip key={l} label={l} active={data.activityLevel === l} onClick={() => set("activityLevel", l)} />
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <InputField label="Horas de sueño" placeholder="7" value={data.sleepHours} onChange={v => set("sleepHours", v)} type="number" />
        <InputField label="Profesión" placeholder="Empresario" value={data.profession} onChange={v => set("profession", v)} />
      </div>
    </div>,
    // Step 2: Training
    <div key={2} className="flex flex-col gap-4 px-4 py-2">
      <div>
        <h2 className="text-xl font-black text-[#1a4731]">Tu entrenamiento</h2>
        <p className="text-[#6b8f71] text-sm mt-1">Para ajustar tu nutrición según lo que haces.</p>
      </div>
      <div>
        <label className="block text-xs font-semibold text-[#4a7c59] mb-2 uppercase tracking-wide">Tipo de entrenamiento</label>
        <div className="grid grid-cols-2 gap-2">
          {["Fuerza", "Cardio", "Híbrido", "Deporte específico"].map(l => (
            <Chip key={l} label={l} active={data.trainType === l} onClick={() => set("trainType", l)} />
          ))}
        </div>
      </div>
      <div>
        <label className="block text-xs font-semibold text-[#4a7c59] mb-2 uppercase tracking-wide">Días por semana</label>
        <div className="flex gap-2 flex-wrap">
          {["1","2","3","4","5","6","7"].map(n => (
            <Chip key={n} label={n} active={data.trainFreq === n} onClick={() => set("trainFreq", n)} />
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-xs font-semibold text-[#4a7c59] mb-2 uppercase tracking-wide">Duración (min)</label>
          <div className="flex gap-2 flex-wrap">
            {["30","45","60","90"].map(n => (
              <Chip key={n} label={n} active={data.trainDuration === n} onClick={() => set("trainDuration", n)} />
            ))}
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#4a7c59] mb-2 uppercase tracking-wide">Horario</label>
          <div className="flex gap-2 flex-wrap">
            {["Mañana","Tarde","Noche"].map(t => (
              <Chip key={t} label={t} active={data.trainTime === t} onClick={() => set("trainTime", t)} />
            ))}
          </div>
        </div>
      </div>
    </div>,
    // Step 3: Goals
    <div key={3} className="flex flex-col gap-4 px-4 py-2">
      <div>
        <h2 className="text-xl font-black text-[#1a4731]">¿Qué quieres lograr?</h2>
        <p className="text-[#6b8f71] text-sm mt-1">Puedes seleccionar más de uno.</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {["Perder grasa", "Ganar músculo", "Recomposición", "Rendimiento", "Salud general"].map(g => (
          <Chip key={g} label={g} active={data.goals.includes(g)} onClick={() => toggleArr("goals", g)} />
        ))}
      </div>
      <div>
        <label className="block text-xs font-semibold text-[#4a7c59] mb-1.5 uppercase tracking-wide">Cuéntame más (opcional)</label>
        <textarea value={data.goalNote} onChange={e => set("goalNote", e.target.value)} placeholder="Ej: Quiero bajar 5kg antes de julio y tener más energía para mi negocio..."
          className="w-full px-4 py-3 rounded-2xl border border-[#d0e8d8] bg-[#f8fdf9] text-[#1a4731] text-sm focus:outline-none focus:border-[#2d6a4f] h-20 resize-none placeholder-[#a8c8b0]" />
      </div>
    </div>,
    // Step 4: Restrictions
    <div key={4} className="flex flex-col gap-4 px-4 py-2">
      <div>
        <h2 className="text-xl font-black text-[#1a4731]">Restricciones y preferencias</h2>
        <p className="text-[#6b8f71] text-sm mt-1">Para que ninguna receta te cause problemas.</p>
      </div>
      <InputField label="Alergias (ej: nueces, mariscos)" placeholder="Ninguna" value={data.allergies} onChange={v => set("allergies", v)} />
      <div>
        <label className="block text-xs font-semibold text-[#4a7c59] mb-2 uppercase tracking-wide">Intolerancias</label>
        <div className="flex gap-2 flex-wrap">
          {["Lactosa", "Gluten", "Fructosa", "Ninguna"].map(l => (
            <Chip key={l} label={l} active={data.intolerances.includes(l)} onClick={() => toggleArr("intolerances", l)} />
          ))}
        </div>
      </div>
      <div>
        <label className="block text-xs font-semibold text-[#4a7c59] mb-2 uppercase tracking-wide">Preferencias</label>
        <div className="flex gap-2 flex-wrap">
          {["Vegetariano", "Sin gluten", "Sin lactosa", "Bajo en carbos", "Otro"].map(l => (
            <Chip key={l} label={l} active={data.prefs.includes(l)} onClick={() => toggleArr("prefs", l)} />
          ))}
        </div>
      </div>
    </div>,
  ];

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#f0faf4] to-[#fafff9] flex flex-col">
      <div className="flex-1 overflow-y-auto pb-32">
        <div className="max-w-[480px] mx-auto pt-8 px-2">
          <div className="mb-6 px-4">
            <Stepper current={step} total={STEPS.length} />
            <p className="text-center text-xs text-[#95a89b] mt-2">{STEPS[step]}</p>
          </div>
          <div className="bg-white rounded-3xl shadow-sm border border-[#edf4ef] overflow-hidden min-h-[360px]">
            {steps[step]}
          </div>
        </div>
      </div>
      <div className="fixed bottom-0 left-0 right-0 bg-white/90 backdrop-blur-md border-t border-[#edf4ef] px-6 py-4 flex gap-3 max-w-[480px] mx-auto left-1/2 -translate-x-1/2 w-full" style={{left:"50%",transform:"translateX(-50%)"}}>
        {step > 0 && (
          <button onClick={() => setStep(s => s - 1)} className="w-12 h-12 rounded-2xl border border-[#d0e8d8] flex items-center justify-center text-[#2d6a4f]">
            <ChevronLeft size={20} />
          </button>
        )}
        <button onClick={() => { if (step < STEPS.length - 1) setStep(s => s + 1); else onComplete(data); }}
          disabled={!canNext()}
          className="flex-1 py-3.5 rounded-2xl font-bold text-white bg-gradient-to-r from-[#2d6a4f] to-[#40916c] disabled:opacity-40 disabled:cursor-not-allowed shadow-lg shadow-[#2d6a4f]/20 active:scale-95 transition-transform flex items-center justify-center gap-2">
          {step === STEPS.length - 1 ? (<><Check size={18}/> ¡Empezar!</>) : (<>Continuar <ChevronRight size={18}/></>)}
        </button>
      </div>
    </div>
  );
}

// ─── HOME TAB ───────────────────────────────────────────────────────────────

function HomeTab({ profile, pantry, recipeHistory }) {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Buenos días" : hour < 18 ? "Buenas tardes" : "Buenas noches";
  const cats = [...new Set(pantry.map(i => i.category))];
  const totalItems = pantry.length;

  return (
    <div className="p-4 space-y-4">
      <div className="bg-gradient-to-br from-[#1a4731] to-[#2d6a4f] rounded-3xl p-5 text-white shadow-xl shadow-[#1a4731]/20">
        <p className="text-[#95d5b2] text-sm font-medium">{greeting} 👋</p>
        <h1 className="text-2xl font-black mt-0.5">{profile?.name || "Atleta"}</h1>
        <div className="mt-3 flex gap-2 flex-wrap">
          {profile?.goals?.map(g => (
            <span key={g} className="text-xs bg-white/15 rounded-xl px-2.5 py-1 font-medium">{g}</span>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2">
          {[["🏃", profile?.trainType || "—", "Entreno"], ["😴", `${profile?.sleepHours || "—"}h`, "Sueño"], ["⚡", profile?.activityLevel || "—", "Actividad"]].map(([ico, val, lbl]) => (
            <div key={lbl} className="bg-white/10 rounded-2xl p-2.5 text-center">
              <span className="text-base">{ico}</span>
              <p className="font-bold text-sm mt-0.5">{val}</p>
              <p className="text-[#95d5b2] text-xs">{lbl}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="bg-white rounded-2xl p-4 border border-[#edf4ef] shadow-sm">
          <div className="w-9 h-9 bg-[#f0faf4] rounded-xl flex items-center justify-center mb-2"><ShoppingBag size={18} className="text-[#2d6a4f]"/></div>
          <p className="text-2xl font-black text-[#1a4731]">{totalItems}</p>
          <p className="text-xs text-[#6b8f71] font-medium">ingredientes en despensa</p>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-[#edf4ef] shadow-sm">
          <div className="w-9 h-9 bg-[#fff7ed] rounded-xl flex items-center justify-center mb-2"><ChefHat size={18} className="text-[#f97316]"/></div>
          <p className="text-2xl font-black text-[#1a4731]">{recipeHistory.length}</p>
          <p className="text-xs text-[#6b8f71] font-medium">recetas cocinadas</p>
        </div>
      </div>

      {totalItems > 0 && (
        <div className="bg-white rounded-2xl p-4 border border-[#edf4ef] shadow-sm">
          <p className="text-xs font-bold text-[#4a7c59] uppercase tracking-wide mb-3">Tu despensa tiene</p>
          <div className="flex gap-2 flex-wrap">
            {cats.map(c => (
              <span key={c} className={`text-xs font-medium px-2.5 py-1 rounded-xl ${catColors[c] || catColors.otro}`}>
                {catIcons[c]} {c}
              </span>
            ))}
          </div>
          <p className="text-[#95a89b] text-xs mt-2">Tu despensa está lista para trabajar por ti.</p>
        </div>
      )}

      {recipeHistory.length > 0 && (
        <div>
          <p className="text-xs font-bold text-[#4a7c59] uppercase tracking-wide mb-2">Últimas cocinadas</p>
          <div className="space-y-2">
            {recipeHistory.slice(0, 3).map((r, i) => (
              <div key={i} className="bg-white rounded-2xl px-4 py-3 border border-[#edf4ef] flex items-center gap-3">
                <div className="w-8 h-8 bg-[#f0faf4] rounded-xl flex items-center justify-center"><Check size={14} className="text-[#2d6a4f]"/></div>
                <div>
                  <p className="text-sm font-semibold text-[#1a4731]">{r.titulo}</p>
                  <p className="text-xs text-[#95a89b]">{r.macros?.kcal} kcal · {r.macros?.proteina_g}g proteína</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {totalItems === 0 && (
        <EmptyState icon="🛒" title="Despensa vacía" desc="Ve a la pestaña Despensa y sube tu primer ticket de compra para empezar." />
      )}
    </div>
  );
}

// ─── PANTRY TAB ─────────────────────────────────────────────────────────────

function PantryTab({ state, dispatch }) {
  const { pantry, loading, error, ticketHistory } = state;
  const fileRef = useRef();
  const [feedback, setFeedback] = useState(null);
  const [activeSection, setActiveSection] = useState("pantry");

  const handleTicket = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    dispatch({ type: "SET_LOADING", payload: true });
    dispatch({ type: "SET_ERROR", payload: null });
    setFeedback(null);
    try {
      const b64 = await fileToBase64(file);
      const mediaType = file.type || "image/jpeg";
      const text = await callClaude([{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data: b64 } },
          { type: "text", text: `Lee este ticket de compra y devuelve SOLO un JSON estricto sin ningún texto adicional, sin markdown, sin explicación. La estructura debe ser exactamente: {"items":[{"name":"Nombre del producto","quantity":1,"unit":"kg","category":"proteina"}]}. Las categorías permitidas son exactamente: proteina, carbohidrato, verdura, fruta, lacteo, grasa, otro. Extrae cada alimento o ingrediente del ticket con su cantidad y unidad.` }
        ]
      }]);
      const parsed = parseClaudeJson(text);
      if (!parsed.items || !Array.isArray(parsed.items)) throw new Error("No se encontraron ingredientes en el ticket.");
      dispatch({ type: "MERGE_PANTRY", payload: parsed.items });
      const ticket = { date: new Date().toLocaleDateString("es-MX"), count: parsed.items.length, items: parsed.items.slice(0, 5) };
      dispatch({ type: "ADD_TICKET", payload: ticket });
      await saveState("pantry:items", mergePantryItems(pantry, parsed.items));
      await saveState("history:tickets", [ticket, ...ticketHistory].slice(0, 20));
      setFeedback({ type: "success", message: `¡Perfecto! Se agregaron ${parsed.items.length} ingredientes a tu despensa.` });
    } catch (err) {
      dispatch({ type: "SET_ERROR", payload: err.message || "No pudimos leer el ticket. Intenta con una foto más clara." });
    } finally {
      dispatch({ type: "SET_LOADING", payload: false });
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleDelete = async (item) => {
    const updated = pantry.filter(i => i.name.toLowerCase() !== item.name.toLowerCase());
    dispatch({ type: "SET_PANTRY", payload: updated });
    await saveState("pantry:items", updated);
  };

  const cats = [...new Set(pantry.map(i => i.category))];

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-black text-[#1a4731]">Despensa</h2>
        <span className="text-xs bg-[#f0faf4] text-[#2d6a4f] font-bold px-3 py-1 rounded-xl border border-[#b7ddc8]">{pantry.length} items</span>
      </div>

      <button onClick={() => fileRef.current?.click()} disabled={loading}
        className="w-full py-4 bg-gradient-to-r from-[#2d6a4f] to-[#40916c] text-white rounded-2xl font-bold flex items-center justify-center gap-3 shadow-lg shadow-[#2d6a4f]/20 active:scale-95 transition-transform disabled:opacity-60">
        <Camera size={22} />
        <span>Subir ticket de compra</span>
      </button>
      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleTicket} />

      {loading && <LoadingPulse text="Leyendo tu ticket…" />}

      {feedback && (
        <div className="bg-[#f0faf4] border border-[#95d5b2] rounded-2xl p-3.5 flex items-center gap-3">
          <div className="w-8 h-8 bg-[#2d6a4f] rounded-xl flex items-center justify-center"><Check size={15} className="text-white"/></div>
          <p className="text-sm text-[#2d6a4f] font-medium flex-1">{feedback.message}</p>
          <button onClick={() => setFeedback(null)}><X size={14} className="text-[#95a89b]"/></button>
        </div>
      )}

      {error && <ErrorBanner message={error} onDismiss={() => dispatch({ type: "SET_ERROR", payload: null })} onRetry={() => fileRef.current?.click()} />}

      <div className="flex gap-2">
        {["pantry", "history"].map(s => (
          <button key={s} onClick={() => setActiveSection(s)}
            className={`flex-1 py-2 rounded-xl text-sm font-semibold transition-all ${activeSection === s ? "bg-[#2d6a4f] text-white" : "bg-[#f0faf4] text-[#4a7c59]"}`}>
            {s === "pantry" ? "Ingredientes" : "Historial"}
          </button>
        ))}
      </div>

      {activeSection === "pantry" && (
        <>
          {pantry.length === 0 ? (
            <EmptyState icon="🛒" title="Despensa vacía" desc="Sube tu primer ticket de compra con el botón de arriba." />
          ) : (
            cats.map(cat => (
              <div key={cat}>
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-sm">{catIcons[cat]}</span>
                  <p className="text-xs font-bold text-[#4a7c59] uppercase tracking-wide capitalize">{cat}</p>
                  <span className="text-xs text-[#95a89b]">({pantry.filter(i => i.category === cat).length})</span>
                </div>
                <div className="space-y-2 mb-3">
                  {pantry.filter(i => i.category === cat).map((item, i) => (
                    <PantryCard key={i} item={item} onDelete={handleDelete} />
                  ))}
                </div>
              </div>
            ))
          )}
        </>
      )}

      {activeSection === "history" && (
        <>
          {ticketHistory.length === 0 ? (
            <EmptyState icon="📄" title="Sin historial" desc="Los tickets que subas aparecerán aquí con fecha y resumen." />
          ) : (
            <div className="space-y-3">
              {ticketHistory.map((t, i) => (
                <div key={i} className="bg-white rounded-2xl p-4 border border-[#edf4ef]">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-bold text-[#4a7c59]">{t.date}</p>
                    <span className="text-xs bg-[#f0faf4] text-[#2d6a4f] font-bold px-2 py-0.5 rounded-lg">{t.count} items</span>
                  </div>
                  <div className="flex gap-1.5 flex-wrap">
                    {t.items?.map((item, j) => (
                      <span key={j} className="text-xs bg-[#f8fdf9] text-[#3d5a47] px-2 py-0.5 rounded-lg border border-[#edf4ef] capitalize">{item.name}</span>
                    ))}
                    {t.count > 5 && <span className="text-xs text-[#95a89b]">+{t.count - 5} más</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ─── RECIPES TAB ─────────────────────────────────────────────────────────────

function RecipesTab({ state, dispatch }) {
  const { profile, pantry, recipeHistory, loading, error } = state;
  const [recipes, setRecipes] = useState([]);
  const [generated, setGenerated] = useState(false);

  const generateRecipes = async () => {
    if (!profile) return;
    dispatch({ type: "SET_LOADING", payload: true });
    dispatch({ type: "SET_ERROR", payload: null });
    try {
      const prompt = `Eres un coach de nutrición experto. El usuario tiene este perfil:
- Nombre: ${profile.name}, Edad: ${profile.age}, Peso: ${profile.weight}kg, Altura: ${profile.height}cm
- Actividad: ${profile.activityLevel}, Sueño: ${profile.sleepHours}h
- Entrenamiento: ${profile.trainType}, ${profile.trainFreq} días/semana, ${profile.trainDuration} min, en ${profile.trainTime}
- Objetivos: ${profile.goals?.join(", ")}. ${profile.goalNote || ""}
- Alergias: ${profile.allergies || "ninguna"}
- Intolerancias: ${profile.intolerances?.join(", ") || "ninguna"}
- Preferencias: ${profile.prefs?.join(", ") || "ninguna"}

Despensa disponible:
${pantry.map(i => `- ${i.name}: ${i.quantity} ${i.unit}`).join("\n")}

Genera 3 recetas personalizadas usando principalmente los ingredientes disponibles. Responde SOLO con JSON estricto sin markdown ni texto adicional:
{"recetas":[{"titulo":"...","tiempo_min":20,"dificultad":"fácil|media|alta","macros":{"kcal":0,"proteina_g":0,"carbos_g":0,"grasas_g":0},"ingredientes_usados":[{"name":"...","quantity":0,"unit":"..."}],"ingredientes_faltan":[{"name":"...","quantity":0,"unit":"..."}],"pasos":["..."],"encaje_objetivo":"..."}]}`;
      const text = await callClaude([{ role: "user", content: prompt }]);
      const parsed = parseClaudeJson(text);
      if (!parsed.recetas || !Array.isArray(parsed.recetas)) throw new Error("No se pudieron generar las recetas.");
      setRecipes(parsed.recetas);
      setGenerated(true);
    } catch (err) {
      dispatch({ type: "SET_ERROR", payload: err.message });
    } finally {
      dispatch({ type: "SET_LOADING", payload: false });
    }
  };

  const handleCook = async (recipe) => {
    dispatch({ type: "SUBTRACT_PANTRY", payload: recipe.ingredientes_usados || [] });
    dispatch({ type: "ADD_RECIPE", payload: recipe });
    const newPantry = subtractPantryItems(pantry, recipe.ingredientes_usados || []);
    await saveState("pantry:items", newPantry);
    await saveState("history:recipes", [recipe, ...recipeHistory].slice(0, 20));
  };

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-black text-[#1a4731]">Recetas</h2>
        {generated && (
          <button onClick={generateRecipes} className="flex items-center gap-1 text-xs text-[#2d6a4f] font-bold bg-[#f0faf4] px-3 py-1.5 rounded-xl border border-[#b7ddc8]">
            <RefreshCw size={12}/> Nuevas
          </button>
        )}
      </div>

      {!loading && !generated && (
        <div className="bg-gradient-to-br from-[#f0faf4] to-[#e8f5ec] rounded-3xl p-6 text-center border border-[#b7ddc8]">
          <div className="w-16 h-16 bg-white rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-sm">
            <ChefHat size={28} className="text-[#2d6a4f]"/>
          </div>
          <h3 className="font-black text-[#1a4731] text-lg mb-2">Vamos a cocinar algo que encaje contigo</h3>
          <p className="text-[#6b8f71] text-sm mb-5">Usaré tu perfil y despensa para sugerirte las mejores opciones para tu objetivo.</p>
          <button onClick={generateRecipes} disabled={!profile}
            className="w-full py-4 bg-gradient-to-r from-[#2d6a4f] to-[#40916c] text-white rounded-2xl font-bold shadow-lg shadow-[#2d6a4f]/20 active:scale-95 transition-transform flex items-center justify-center gap-2 disabled:opacity-50">
            <Zap size={20}/> ¿Qué cocino hoy?
          </button>
          {!profile && <p className="text-xs text-[#f97316] mt-2">Completa tu perfil primero.</p>}
        </div>
      )}

      {loading && <LoadingPulse text="Buscando recetas que encajen contigo…" />}

      {error && <ErrorBanner message={error} onRetry={generateRecipes} onDismiss={() => dispatch({ type: "SET_ERROR", payload: null })} />}

      {!loading && generated && recipes.length > 0 && (
        <div className="space-y-4">
          {recipes.map((r, i) => (
            <RecipeCard key={i} recipe={r} onCook={handleCook} />
          ))}
        </div>
      )}

      {recipeHistory.length > 0 && (
        <div>
          <p className="text-xs font-bold text-[#4a7c59] uppercase tracking-wide mb-2 mt-2">Historial de comidas</p>
          <div className="space-y-2">
            {recipeHistory.slice(0, 5).map((r, i) => (
              <div key={i} className="bg-white rounded-2xl px-4 py-3 border border-[#edf4ef] flex items-center gap-3">
                <div className="w-8 h-8 bg-[#f0faf4] rounded-xl flex items-center justify-center text-sm">✅</div>
                <div>
                  <p className="text-sm font-semibold text-[#1a4731]">{r.titulo}</p>
                  <p className="text-xs text-[#95a89b]">{r.macros?.kcal} kcal · {r.tiempo_min} min</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── PROFILE TAB ─────────────────────────────────────────────────────────────

function ProfileTab({ profile, onEdit }) {
  if (!profile) return (
    <div className="p-4">
      <EmptyState icon="👤" title="Sin perfil" desc="Completa tu perfil para empezar a recibir recomendaciones personalizadas." />
    </div>
  );

  const Row = ({ label, value }) => (
    <div className="flex items-center justify-between py-3 border-b border-[#f0f7f3] last:border-0">
      <span className="text-sm text-[#6b8f71]">{label}</span>
      <span className="text-sm font-semibold text-[#1a4731]">{value || "—"}</span>
    </div>
  );

  return (
    <div className="p-4 space-y-4">
      <div className="bg-gradient-to-br from-[#1a4731] to-[#2d6a4f] rounded-3xl p-6 text-white text-center shadow-xl shadow-[#1a4731]/20">
        <div className="w-16 h-16 bg-white/20 rounded-2xl flex items-center justify-center mx-auto mb-3 text-3xl">
          {profile.name?.[0]?.toUpperCase() || "?"}
        </div>
        <h2 className="text-xl font-black">{profile.name}</h2>
        <p className="text-[#95d5b2] text-sm mt-1">{profile.profession || "Deportista"}</p>
        <div className="flex justify-center gap-2 mt-3 flex-wrap">
          {profile.goals?.map(g => (
            <span key={g} className="text-xs bg-white/15 rounded-xl px-2.5 py-1 font-medium">{g}</span>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl p-4 border border-[#edf4ef]">
        <p className="text-xs font-bold text-[#4a7c59] uppercase tracking-wide mb-2">Datos físicos</p>
        <Row label="Edad" value={`${profile.age} años`} />
        <Row label="Peso" value={`${profile.weight} kg`} />
        <Row label="Altura" value={`${profile.height} cm`} />
        <Row label="Actividad" value={profile.activityLevel} />
        <Row label="Sueño" value={`${profile.sleepHours}h diarias`} />
      </div>

      <div className="bg-white rounded-2xl p-4 border border-[#edf4ef]">
        <p className="text-xs font-bold text-[#4a7c59] uppercase tracking-wide mb-2">Entrenamiento</p>
        <Row label="Tipo" value={profile.trainType} />
        <Row label="Frecuencia" value={`${profile.trainFreq} días/semana`} />
        <Row label="Duración" value={`${profile.trainDuration} min`} />
        <Row label="Horario" value={profile.trainTime} />
      </div>

      {(profile.allergies || profile.intolerances?.length > 0 || profile.prefs?.length > 0) && (
        <div className="bg-white rounded-2xl p-4 border border-[#edf4ef]">
          <p className="text-xs font-bold text-[#4a7c59] uppercase tracking-wide mb-2">Restricciones</p>
          {profile.allergies && <Row label="Alergias" value={profile.allergies} />}
          {profile.intolerances?.length > 0 && <Row label="Intolerancias" value={profile.intolerances.join(", ")} />}
          {profile.prefs?.length > 0 && <Row label="Preferencias" value={profile.prefs.join(", ")} />}
        </div>
      )}

      <button onClick={onEdit} className="w-full py-3.5 rounded-2xl border-2 border-[#d0e8d8] text-[#2d6a4f] font-bold text-sm flex items-center justify-center gap-2 active:scale-95 transition-transform">
        <Settings size={16}/> Editar perfil
      </button>
    </div>
  );
}

// ─── TAB BAR ─────────────────────────────────────────────────────────────────

function TabBar({ active, setActive }) {
  const tabs = [
    { id: "home", icon: Home, label: "Inicio" },
    { id: "pantry", icon: ShoppingBag, label: "Despensa" },
    { id: "recipes", icon: ChefHat, label: "Recetas" },
    { id: "profile", icon: User, label: "Perfil" },
  ];
  return (
    <div className="fixed bottom-0 left-0 right-0 bg-white/90 backdrop-blur-xl border-t border-[#edf4ef] px-2 py-2 z-50">
      <div className="max-w-[480px] mx-auto flex">
        {tabs.map(({ id, icon: Icon, label }) => (
          <button key={id} onClick={() => setActive(id)}
            className={`flex-1 flex flex-col items-center gap-0.5 py-1.5 rounded-xl transition-all ${active === id ? "text-[#2d6a4f]" : "text-[#95a89b]"}`}>
            <div className={`w-10 h-6 flex items-center justify-center rounded-xl transition-all ${active === id ? "bg-[#f0faf4]" : ""}`}>
              <Icon size={19} strokeWidth={active === id ? 2.5 : 1.8} />
            </div>
            <span className={`text-[10px] font-${active === id ? "bold" : "medium"}`}>{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── MAIN APP ─────────────────────────────────────────────────────────────────

export default function HGFitness() {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [tab, setTab] = useState("home");
  const [editingProfile, setEditingProfile] = useState(false);
  const [appReady, setAppReady] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [profile, pantry, recipeHistory, ticketHistory] = await Promise.all([
          loadState("profile:user"), loadState("pantry:items"),
          loadState("history:recipes"), loadState("history:tickets"),
        ]);
        dispatch({ type: "LOAD_ALL", payload: {
          profile: profile || null,
          pantry: pantry || [],
          recipeHistory: recipeHistory || [],
          ticketHistory: ticketHistory || [],
        }});
      } catch {}
      setAppReady(true);
    })();
  }, []);

  const handleOnboardingComplete = async (data) => {
    const profile = {
      name: data.name, age: data.age, weight: data.weight, height: data.height,
      activityLevel: data.activityLevel, sleepHours: data.sleepHours, profession: data.profession,
      trainType: data.trainType, trainFreq: data.trainFreq, trainDuration: data.trainDuration, trainTime: data.trainTime,
      goals: data.goals, goalNote: data.goalNote,
      allergies: data.allergies, intolerances: data.intolerances, prefs: data.prefs,
    };
    dispatch({ type: "SET_PROFILE", payload: profile });
    await saveState("profile:user", profile);
  };

  if (!appReady) return (
    <div className="min-h-screen bg-[#f0faf4] flex items-center justify-center">
      <LoadingPulse text="Iniciando HG Fitness…" />
    </div>
  );

  if (!state.profile || editingProfile) return (
    <div className="max-w-[480px] mx-auto">
      <OnboardingFlow onComplete={async (data) => { await handleOnboardingComplete(data); setEditingProfile(false); }} />
    </div>
  );

  const renderTab = () => {
    switch (tab) {
      case "home": return <HomeTab profile={state.profile} pantry={state.pantry} recipeHistory={state.recipeHistory} />;
      case "pantry": return <PantryTab state={state} dispatch={dispatch} />;
      case "recipes": return <RecipesTab state={state} dispatch={dispatch} />;
      case "profile": return <ProfileTab profile={state.profile} onEdit={() => setEditingProfile(true)} />;
      default: return null;
    }
  };

  return (
    <div className="min-h-screen bg-[#f8fdf9]" style={{ fontFamily: "'DM Sans', 'Nunito', sans-serif" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800;900&display=swap');
        * { -webkit-tap-highlight-color: transparent; }
        ::-webkit-scrollbar { display: none; }
      `}</style>
      <div className="max-w-[480px] mx-auto pb-20 overflow-y-auto min-h-screen">
        <div className="sticky top-0 z-40 bg-[#f8fdf9]/90 backdrop-blur-md px-4 pt-4 pb-3 border-b border-[#edf4ef]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 bg-gradient-to-br from-[#2d6a4f] to-[#52b788] rounded-lg flex items-center justify-center">
              <Leaf size={14} className="text-white" />
            </div>
            <span className="font-black text-[#1a4731] text-lg tracking-tight">HG Fitness</span>
            <span className="text-xs text-[#95a89b] font-medium ml-auto">Coach de Nutrición IA</span>
          </div>
        </div>
        {renderTab()}
      </div>
      <TabBar active={tab} setActive={setTab} />
    </div>
  );
}
