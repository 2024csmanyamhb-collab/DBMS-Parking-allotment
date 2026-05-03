import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { io } from 'socket.io-client';
import { GoogleGenAI } from "@google/genai";
import { 
  Car, 
  Bike, 
  Truck, 
  MapPin, 
  CheckCircle2, 
  Clock, 
  CreditCard, 
  LayoutDashboard, 
  LogOut, 
  LogIn,
  AlertCircle,
  Receipt,
  Search,
  ChevronRight,
  MessageSquare,
  Send,
  Sparkles,
  Bot,
  User as UserIcon,
  BarChart3,
  History,
  TrendingUp,
  PieChart as PieChartIcon
} from 'lucide-react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  PieChart, 
  Pie, 
  Cell,
  LineChart,
  Line,
  AreaChart,
  Area
} from 'recharts';

// --- Types ---

interface Slot {
  slotNumber: string;
  type: 'compact' | 'standard' | 'large';
  status: 'available' | 'occupied';
  gateDistances: Record<string, number>;
  currentVehicle?: {
    vehicleType: string;
    entryTime: string;
  };
}

interface ReceiptData {
  slotNumber: string;
  entryTime: string;
  exitTime: string;
  durationMinutes: number;
  fee: number;
}

interface Transaction {
  _id: string;
  slotNumber: string;
  vehicleType: string;
  entryTime: string;
  exitTime?: string;
  fee?: number;
  status: 'active' | 'completed';
}

// --- Components ---

const socket = io();

export default function App() {
  const [view, setView] = useState<'entrance' | 'exit' | 'dashboard' | 'chat' | 'analytics'>('dashboard');
  const [slots, setSlots] = useState<Slot[]>([]);
  const [revenue, setRevenue] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchSlots();
    fetchRevenue();

    socket.on('slotUpdate', (updatedSlot: Slot) => {
      setSlots(prev => prev.map(s => s.slotNumber === updatedSlot.slotNumber ? updatedSlot : s));
      fetchRevenue();
    });

    return () => {
      socket.off('slotUpdate');
    };
  }, []);

  const fetchRevenue = async () => {
    try {
      const res = await fetch('/api/revenue');
      const data = await res.json();
      setRevenue(data.totalRevenue || 0);
    } catch (err) {
      console.error('Failed to fetch revenue', err);
    }
  };

  const fetchSlots = async () => {
    try {
      const res = await fetch('/api/slots');
      const data = await res.json();
      if (Array.isArray(data)) {
        setSlots(data);
      } else {
        console.error('Expected array of slots, got:', data);
        setSlots([]);
      }
      setLoading(false);
    } catch (err) {
      console.error('Failed to fetch slots', err);
      setLoading(false);
      setSlots([]);
    }
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* Sidebar Navigation */}
      <nav id="sidebar" className="w-full md:w-64 bg-slate-900 border-b md:border-b-0 md:border-r border-slate-800 p-6 flex flex-col gap-8">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 bg-indigo-600 rounded-lg">
            <Car className="text-white w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold tracking-tight">ParkFlow</h1>
        </div>

        <div className="flex flex-col gap-2">
          <NavButton 
            active={view === 'dashboard'} 
            onClick={() => setView('dashboard')}
            icon={<LayoutDashboard className="w-4 h-4" />}
            label="Real-time Map"
          />
          <NavButton 
            active={view === 'entrance'} 
            onClick={() => setView('entrance')}
            icon={<LogIn className="w-4 h-4" />}
            label="Entrance Gate"
          />
          <NavButton 
            active={view === 'exit'} 
            onClick={() => setView('exit')}
            icon={<LogOut className="w-4 h-4" />}
            label="Exit Gate"
          />
          <NavButton 
            active={view === 'chat'} 
            onClick={() => setView('chat')}
            icon={<MessageSquare className="w-4 h-4" />}
            label="AI Assistant"
          />
          <NavButton 
            active={view === 'analytics'} 
            onClick={() => setView('analytics')}
            icon={<BarChart3 className="w-4 h-4" />}
            label="Analytics"
          />
        </div>

        <div className="mt-auto pt-8">
          <div className="p-4 bg-slate-800/50 rounded-xl border border-slate-700/50">
            <p className="text-xs text-slate-400 mb-2">Connected Gates</p>
            <div className="flex items-center gap-2 text-sm font-medium">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              Main Gate 1 & 2
            </div>
          </div>
        </div>
      </nav>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto p-6 md:p-12">
        <AnimatePresence mode="wait">
          {view === 'dashboard' && (
            <DashboardView key="dashboard" slots={slots} loading={loading} revenue={revenue} />
          )}
          {view === 'entrance' && (
            <EntranceView key="entrance" onAllocated={() => { fetchSlots(); fetchRevenue(); }} />
          )}
          {view === 'exit' && (
            <ExitView key="exit" onCheckout={() => { fetchSlots(); fetchRevenue(); }} />
          )}
          {view === 'chat' && (
            <ChatView key="chat" slots={slots} revenue={revenue} />
          )}
          {view === 'analytics' && (
            <AnalyticsView key="analytics" revenue={revenue} />
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}

// --- View Components ---

function DashboardView({ slots, loading, revenue }: { slots: Slot[], loading: boolean, revenue: number }) {
  const stats = useMemo(() => {
    return {
      total: slots.length,
      available: slots.filter(s => s.status === 'available').length,
      occupied: slots.filter(s => s.status === 'occupied').length,
    };
  }, [slots]);

  const groupedSlots = useMemo(() => {
    return {
      compact: slots.filter(s => s.type === 'compact').sort((a, b) => a.slotNumber.localeCompare(b.slotNumber)),
      standard: slots.filter(s => s.type === 'standard').sort((a, b) => a.slotNumber.localeCompare(b.slotNumber)),
      large: slots.filter(s => s.type === 'large').sort((a, b) => a.slotNumber.localeCompare(b.slotNumber)),
    };
  }, [slots]);

  return (
    <motion.div 
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="max-w-6xl mx-auto"
    >
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-12">
        <div>
          <h2 className="text-3xl font-bold mb-2">Facility Dashboard</h2>
          <p className="text-slate-400">Live floor map and occupancy analytics.</p>
        </div>
        <div className="flex flex-wrap gap-4">
          <StatCard label="Live Revenue" value={`$${revenue.toFixed(2)}`} color="text-indigo-400" icon={<CreditCard size={16}/>} />
          <StatCard label="Total Capacity" value={stats.total} icon={<LayoutDashboard size={16}/>} />
          <StatCard label="Available" value={stats.available} color="text-indigo-400" icon={<CheckCircle2 size={16}/>}/>
          <StatCard label="Occupied" value={stats.occupied} color="text-rose-400" icon={<Clock size={16}/>}/>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
          {[...Array(12)].map((_, i) => (
            <div key={i} className="aspect-square bg-slate-900 border border-slate-800 animate-pulse rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="space-y-12">
          <SectionView title="Compact Slots (Bikes)" slots={groupedSlots.compact} icon={<Bike size={18} />} />
          <SectionView title="Standard Slots (Cars)" slots={groupedSlots.standard} icon={<Car size={18} />} />
          <SectionView title="Large Slots (SUVs/Trucks)" slots={groupedSlots.large} icon={<Truck size={18} />} />
        </div>
      )}
    </motion.div>
  );
}

function SectionView({ title, slots, icon }: { title: string, slots: Slot[], icon: React.ReactNode }) {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-slate-300 font-bold px-1 border-l-2 border-indigo-500 pl-4">
        {icon}
        {title}
        <span className="text-xs bg-slate-800 text-slate-500 px-2 py-0.5 rounded-full font-mono ml-auto">
          {slots.filter(s => s.status === 'occupied').length}/{slots.length} Occupied
        </span>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
        {slots.map((slot) => (
          <SlotCard key={slot.slotNumber} slot={slot} />
        ))}
      </div>
    </div>
  );
}

function EntranceView({ onAllocated }: { onAllocated: () => void }) {
  const [gate, setGate] = useState('Gate 1');
  const [step, setStep] = useState(1);
  const [vehicle, setVehicle] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const allocate = async (vType: string) => {
    setVehicle(vType);
    try {
      const res = await fetch('/api/allocate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vehicleType: vType, gate })
      });
      const data = await res.json();
      if (data.success) {
        setResult(data);
        setStep(2);
        onAllocated();
      } else {
        setError(data.error);
      }
    } catch (err) {
      setError('Connection failed. Please try again.');
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      className="max-w-2xl mx-auto py-12"
    >
      {step === 1 ? (
        <div id="entrance-form">
          <div className="mb-12 text-center">
            <h2 className="text-4xl font-black mb-4 uppercase tracking-tight">Entrance Portal</h2>
            <div className="inline-flex p-1 bg-slate-800 rounded-full">
              <button 
                onClick={() => setGate('Gate 1')}
                className={`px-4 py-2 rounded-full text-sm transition-all ${gate === 'Gate 1' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}
              >
                Gate 01
              </button>
              <button 
                onClick={() => setGate('Gate 2')}
                className={`px-4 py-2 rounded-full text-sm transition-all ${gate === 'Gate 2' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}
              >
                Gate 02
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <VehicleButton 
              icon={<Bike size={40} />} 
              label="Two Wheeler" 
              desc="Compact slots available"
              onClick={() => allocate('Bike')}
            />
            <VehicleButton 
              icon={<Car size={40} />} 
              label="Standard Sedan" 
              desc="Standard slots available"
              onClick={() => allocate('Car')}
            />
            <VehicleButton 
              icon={<Car size={40} className="scale-110" />} 
              label="Luxury / SUV" 
              desc="Large slots available"
              onClick={() => allocate('SUV')}
            />
            <VehicleButton 
              icon={<Truck size={40} />} 
              label="Heavy Vehicle" 
              desc="Extra space needed"
              onClick={() => allocate('Truck')}
            />
          </div>

          {error && (
            <motion.div 
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-8 p-4 bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-xl flex items-center gap-3"
            >
              <AlertCircle size={18} />
              {error}
            </motion.div>
          )}
        </div>
      ) : (
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-indigo-600 rounded-3xl p-8 md:p-12 text-center shadow-2xl shadow-indigo-600/20 relative overflow-hidden"
        >
          <div className="absolute top-0 right-0 p-12 opacity-10 rotate-12">
            <CheckCircle2 size={120} />
          </div>
          
          <h3 className="text-2xl font-bold mb-8">Access Granted</h3>
          <div className="text-7xl font-black mb-8 tracking-tighter">{result.slot}</div>
          <p className="text-indigo-200 mb-12 max-w-sm mx-auto">
            Your space has been reserved. Please proceed to <strong>Row A</strong> via the marked path.
          </p>
          
          <div className="grid grid-cols-2 gap-4 mb-12">
            <div className="bg-white/10 rounded-2xl p-4">
              <span className="block text-xs uppercase text-indigo-200 mb-1">Gate</span>
              <span className="font-bold">{result.gate}</span>
            </div>
            <div className="bg-white/10 rounded-2xl p-4">
              <span className="block text-xs uppercase text-indigo-200 mb-1">Time</span>
              <span className="font-bold">{new Date(result.entryTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
          </div>

          <button 
            onClick={() => { setStep(1); setResult(null); setError(null); }}
            className="w-full py-4 bg-white text-indigo-600 font-bold rounded-2xl hover:bg-slate-50 transition-colors"
          >
            Finish Transaction
          </button>
        </motion.div>
      )}
    </motion.div>
  );
}

function ExitView({ onCheckout }: { onCheckout: () => void }) {
  const [slotNum, setSlotNum] = useState('');
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleCheckout = async () => {
    if (!slotNum) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slotNumber: slotNum.toUpperCase() })
      });
      const data = await res.json();
      if (data.success) {
        setReceipt(data);
        onCheckout();
      } else {
        setError(data.error);
      }
    } catch (err) {
      setError('System unavailable. Contact staff.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="max-w-xl mx-auto py-12"
    >
      {!receipt ? (
        <div id="checkout-form">
          <h2 className="text-4xl font-black mb-8 uppercase tracking-tight text-center">Exit Payment</h2>
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-xl">
             <div className="mb-8">
                <label className="block text-xs uppercase text-slate-400 font-bold mb-4">Enter Slot Number</label>
                <div className="relative">
                  <input 
                    type="text" 
                    value={slotNum}
                    onChange={(e) => setSlotNum(e.target.value)}
                    placeholder="e.g. A12"
                    className="w-full bg-slate-800 border-2 border-slate-700 rounded-2xl py-6 px-12 text-3xl font-black focus:border-indigo-500 focus:outline-none transition-all uppercase"
                  />
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />
                </div>
             </div>

             <button 
              onClick={handleCheckout}
              disabled={loading || !slotNum}
              className="w-full py-6 bg-indigo-600 rounded-2xl font-bold text-xl flex items-center justify-center gap-3 hover:bg-indigo-500 disabled:opacity-50 transition-all shadow-lg shadow-indigo-600/10"
             >
                {loading ? 'Processing...' : (
                  <>
                    Calculate Fee
                    <ChevronRight />
                  </>
                )}
             </button>

             {error && (
              <div className="mt-6 p-4 bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-xl flex items-center gap-2">
                <AlertCircle size={16} />
                {error}
              </div>
             )}
          </div>
        </div>
      ) : (
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-white text-slate-950 p-8 rounded-3xl border border-slate-200 shadow-2xl relative"
        >
          <div className="absolute top-0 left-0 w-full h-2 bg-indigo-600 rounded-t-3xl" />
          
          <div className="flex justify-between items-start mb-12">
            <div className="p-3 bg-indigo-50 rounded-xl text-indigo-600">
              <Receipt size={32} />
            </div>
            <div className="text-right">
              <div className="text-2xl font-black">ParkFlow</div>
              <div className="text-xs text-slate-400 font-bold">TRANSACTION SUCCESS</div>
            </div>
          </div>

          <div className="space-y-6 mb-12">
            <ReceiptRow label="Parking Slot" value={receipt.slotNumber} />
            <ReceiptRow label="Entry Time" value={new Date(receipt.entryTime).toLocaleTimeString()} />
            <ReceiptRow label="Exit Time" value={new Date(receipt.exitTime).toLocaleTimeString()} />
            <ReceiptRow label="Total Duration" value={`${receipt.durationMinutes} ${receipt.durationMinutes === 1 ? 'Minute' : 'Minutes'}`} />
            <div className="pt-6 border-t border-dashed border-slate-200">
              <div className="flex justify-between items-center bg-slate-50 p-4 rounded-xl">
                <span className="font-bold">Total Amount Due</span>
                <span className="text-2xl font-black text-indigo-600">${receipt.fee.toFixed(2)}</span>
              </div>
            </div>
          </div>

          <button 
            onClick={() => { setReceipt(null); setSlotNum(''); }}
            className="w-full py-4 bg-slate-900 text-white rounded-2xl font-bold flex items-center justify-center gap-2 hover:bg-slate-800 transition-all"
          >
            <CreditCard size={18} />
            Complete Payment
          </button>
        </motion.div>
      )}
    </motion.div>
  );
}

// --- Utils ---

function NavButton({ active, onClick, icon, label }: any) {
  return (
    <button 
      onClick={onClick}
      className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all font-medium ${active ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20' : 'text-slate-400 hover:text-white hover:bg-slate-800'}`}
    >
      {icon}
      {label}
    </button>
  );
}

function StatCard({ label, value, color = "text-white", icon }: any) {
  return (
    <div className="bg-slate-900 p-4 rounded-xl border border-slate-800 hidden sm:block">
      <div className="flex items-center gap-2 text-xs text-slate-500 uppercase font-bold mb-1">
        {icon}
        {label}
      </div>
      <div className={`text-2xl font-bold ${color}`}>{value}</div>
    </div>
  );
}

function SlotCard({ slot }: { slot: Slot }) {
  const isOccupied = slot.status === 'occupied';

  const getVehicleIcon = (type: string) => {
    switch (type.toLowerCase()) {
      case 'bike': return <Bike className="w-8 h-8 text-indigo-400" />;
      case 'suv': return <Car className="w-10 h-10 text-indigo-400 scale-125" />;
      case 'truck': return <Truck className="w-10 h-10 text-indigo-400" />;
      default: return <Car className="w-8 h-8 text-indigo-400" />;
    }
  };
  
  return (
    <div className={`relative p-5 rounded-2xl border transition-all duration-300 group overflow-hidden ${isOccupied ? 'bg-indigo-500/5 border-indigo-500/20' : 'bg-slate-900 border-slate-800'}`}>
      <div className="flex justify-between items-start mb-4">
        <span className="text-xl font-black tracking-tighter text-slate-100 group-hover:text-indigo-400 transition-colors uppercase">{slot.slotNumber}</span>
        <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full border ${isOccupied ? 'border-indigo-500/30 text-indigo-400 bg-indigo-500/10' : 'border-slate-700 text-slate-500 bg-slate-800'}`}>
          {slot.type}
        </span>
      </div>
      
      <div className="flex flex-col items-center justify-center p-2 min-h-[80px]">
        {isOccupied ? (
          <motion.div 
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="flex flex-col items-center gap-3"
          >
            {getVehicleIcon(slot.currentVehicle?.vehicleType || 'Car')}
            <div className="text-center">
              <div className="text-[10px] text-slate-500 uppercase font-bold character-tight mb-1">In: {new Date(slot.currentVehicle!.entryTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
              <div className="text-[10px] bg-indigo-500/20 text-indigo-400 px-2 py-0.5 rounded font-mono uppercase tracking-widest">{slot.currentVehicle!.vehicleType}</div>
            </div>
          </motion.div>
        ) : (
          <div className="flex flex-col items-center gap-2 opacity-20 grayscale">
            <MapPin className="w-8 h-8" />
            <div className="text-[10px] uppercase font-black">Empty</div>
          </div>
        )}
      </div>

      <div className={`absolute bottom-0 left-0 w-full h-1 transition-all ${isOccupied ? 'bg-indigo-500' : 'bg-slate-800'}`} />
    </div>
  );
}

function VehicleButton({ icon, label, desc, onClick }: any) {
  return (
    <button 
      onClick={onClick}
      className="group bg-slate-900 border border-slate-800 rounded-3xl p-8 hover:border-indigo-600 transition-all text-left flex flex-col gap-6"
    >
      <div className="p-4 bg-slate-800 rounded-2xl w-fit group-hover:bg-indigo-600 group-hover:text-white transition-all text-slate-400">
        {icon}
      </div>
      <div>
        <div className="text-xl font-bold mb-1 group-hover:text-indigo-400 transition-colors">{label}</div>
        <div className="text-sm text-slate-500">{desc}</div>
      </div>
    </button>
  );
}

function ReceiptRow({ label, value }: { label: string, value: string }) {
  return (
    <div className="flex justify-between items-center">
      <span className="text-sm text-slate-500 font-medium">{label}</span>
      <span className="font-bold text-slate-900">{value}</span>
    </div>
  );
}

// --- Analytics View ---

function AnalyticsView({ revenue }: { revenue: number }) {
  const [analytics, setAnalytics] = useState<any>(null);
  const [history, setHistory] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [aRes, hRes] = await Promise.all([
        fetch('/api/analytics'),
        fetch('/api/transactions')
      ]);
      const [aData, hData] = await Promise.all([aRes.json(), hRes.json()]);
      setAnalytics(aData);
      setHistory(hData);
      setLoading(false);
    } catch (err) {
      console.error('Analytics fetch error', err);
    }
  };

  const COLORS = ['#6366f1', '#a855f7', '#ec4899', '#f43f5e', '#ef4444'];

  if (loading) return <div className="p-12 text-center text-slate-500 animate-pulse">Computing data insights...</div>;

  return (
    <motion.div 
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-7xl mx-auto space-y-12"
    >
      <div>
        <h2 className="text-3xl font-bold mb-2">Revenue Analytics</h2>
        <p className="text-slate-400">Holistic overview of facility performance and transaction history.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Main Charts */}
        <div className="lg:col-span-2 space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Vehicle Type Distribution */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl">
              <h3 className="text-sm font-bold text-slate-400 uppercase mb-6 flex items-center gap-2">
                <PieChartIcon size={14} className="text-indigo-400" />
                Vehicle Distribution
              </h3>
              <div className="h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={analytics?.vehicleChartData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={80}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {analytics?.vehicleChartData.map((entry: any, index: number) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip 
                      contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #1e293b', borderRadius: '12px' }}
                      itemStyle={{ color: '#f8fafc' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap gap-4 mt-4 justify-center">
                {analytics?.vehicleChartData.map((entry: any, index: number) => (
                  <div key={index} className="flex items-center gap-2 text-xs">
                    <div className="w-2 h-2 rounded-full" style={{ backgroundColor: COLORS[index % COLORS.length] }}></div>
                    <span className="text-slate-400">{entry.name}</span>
                    <span className="font-bold">{entry.value}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Revenue Contribution */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl">
              <h3 className="text-sm font-bold text-slate-400 uppercase mb-6 flex items-center gap-2">
                <TrendingUp size={14} className="text-indigo-400" />
                Revenue by Type
              </h3>
              <div className="h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics?.revenueChartData}>
                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#64748b' }} />
                    <Tooltip 
                       cursor={{ fill: 'rgba(99, 102, 241, 0.1)' }}
                       contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #1e293b', borderRadius: '12px' }}
                    />
                    <Bar dataKey="value" fill="#6366f1" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Time Based Activity */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl">
            <h3 className="text-sm font-bold text-slate-400 uppercase mb-8 flex items-center gap-2">
              <Clock size={14} className="text-indigo-400" />
              Hourly Activity & Fees
            </h3>
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analytics?.timelineData}>
                  <defs>
                    <linearGradient id="colorFee" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#6366f1" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis dataKey="time" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#64748b' }} />
                  <YAxis hide />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #1e293b', borderRadius: '12px' }}
                  />
                  <Area type="monotone" dataKey="fee" stroke="#6366f1" fillOpacity={1} fill="url(#colorFee)" />
                  <Line type="monotone" dataKey="allotments" stroke="#a855f7" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Sidebar History Bar */}
        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl h-full flex flex-col">
            <h3 className="text-sm font-bold text-slate-400 uppercase mb-6 flex items-center gap-2">
              <History size={16} className="text-indigo-400" />
              Transaction Log
            </h3>
            
            <div className="flex-1 space-y-4 overflow-y-auto pr-2 custom-scrollbar max-h-[700px]">
              {history.map((t) => (
                <div key={t._id} className="p-4 bg-slate-800/50 rounded-2xl border border-slate-700/50 hover:bg-slate-800 transition-all cursor-default">
                  <div className="flex justify-between items-start mb-2">
                    <span className="font-bold text-indigo-400">{t.slotNumber}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full ${t.status === 'completed' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-indigo-500/10 text-indigo-400'}`}>
                      {t.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-300 mb-1">
                    {t.vehicleType === 'Bike' ? <Bike size={12} /> : t.vehicleType === 'SUV' || t.vehicleType === 'Truck' ? <Truck size={12} /> : <Car size={12} />}
                    {t.vehicleType}
                  </div>
                  <div className="flex justify-between items-end border-t border-slate-700/50 pt-2 mt-2">
                    <div className="text-[10px] text-slate-500">
                      {new Date(t.entryTime).toLocaleDateString()} • {new Date(t.entryTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                    {t.fee && <div className="font-bold text-white">${t.fee}</div>}
                  </div>
                </div>
              ))}
              {history.length === 0 && <div className="text-center py-12 text-slate-600 text-sm italic underline decoration-slate-800 decoration-dotted">No activity yet</div>}
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

function ChatView({ slots, revenue }: { slots: Slot[], revenue: number }) {
  const [messages, setMessages] = useState<Message[]>([
    { role: 'assistant', content: 'Hello! I am your ParkFlow AI Assistant. I have live access to all parking slots and revenue data. How can I help you manage the facility today?' }
  ]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim() || isTyping) return;

    const userMsg = input.trim();
    setInput('');
    setMessages(prev => [...prev, { role: 'user', content: userMsg }]);
    setIsTyping(true);

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY as string });
      
      // Prepare context
      const occupiedSlots = slots.filter(s => s.status === 'occupied').map(s => ({
        id: s.slotNumber,
        type: s.type,
        vehicle: s.currentVehicle?.vehicleType,
        entry: s.currentVehicle?.entryTime
      }));

      const availableCount = slots.length - occupiedSlots.length;

      const systemPrompt = `You are a professional Parking Management Assistant for "ParkFlow".
Current System State:
- Total Slots: ${slots.length}
- Available Slots: ${availableCount}
- Occupied Slots: ${JSON.stringify(occupiedSlots)}
- Total Revenue: $${revenue.toFixed(2)}
- Billing Model: Minute-based ($0.10 - $0.30 per minute depending on vehicle type)

Answer the administrator's questions based on this real-time data. 
- If asked about availability, be specific about vehicle types (Compact, Standard, Large).
- If asked about revenue, report the live total.
- If asked about rates, explain it's minute-based ($0.10 for bikes, $0.20 for cars, $0.30 for large vehicles).
- Keep responses professional, helpful, and concise.
- Use bullet points for lists.`;

      const chatHistory = messages.map(m => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: m.content }]
      }));

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [
          ...chatHistory,
          { role: 'user', parts: [{ text: userMsg }] }
        ],
        config: {
            systemInstruction: systemPrompt
        }
      });

      const aiText = response.text || "I'm sorry, I couldn't process that request.";
      setMessages(prev => [...prev, { role: 'assistant', content: aiText }]);
    } catch (error) {
      console.error('Chat Error:', error);
      setMessages(prev => [...prev, { role: 'assistant', content: "I'm having trouble connecting to my brain right now. Please check your API key or try again later." }]);
    } finally {
      setIsTyping(false);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      className="max-w-4xl mx-auto h-[calc(100vh-8rem)] flex flex-col"
    >
      <div className="mb-6">
        <h2 className="text-3xl font-bold flex items-center gap-3">
          <Sparkles className="text-indigo-400" />
          AI Management Assistant
        </h2>
        <p className="text-slate-400">Context-aware insights for your facility.</p>
      </div>

      <div className="flex-1 bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden flex flex-col shadow-2xl">
        {/* Messages area */}
        <div 
          ref={scrollRef}
          className="flex-1 overflow-y-auto p-6 space-y-6 scrollbar-hide"
        >
          {messages.map((msg, i) => (
            <motion.div 
              key={i}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className={`flex gap-4 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}
            >
              <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${msg.role === 'assistant' ? 'bg-indigo-600' : 'bg-slate-700'}`}>
                {msg.role === 'assistant' ? <Bot size={16} /> : <UserIcon size={16} />}
              </div>
              <div className={`max-w-[80%] p-4 rounded-2xl text-sm leading-relaxed ${msg.role === 'assistant' ? 'bg-slate-800 text-slate-200 rounded-tl-none' : 'bg-indigo-600 text-white rounded-tr-none shadow-lg shadow-indigo-600/10'}`}>
                {msg.content.split('\n').map((line, idx) => (
                  <p key={idx} className={line.trim().startsWith('-') ? 'ml-4' : ''}>
                    {line}
                  </p>
                ))}
              </div>
            </motion.div>
          ))}
          {isTyping && (
            <div className="flex gap-4">
              <div className="w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center animate-pulse">
                <Bot size={16} />
              </div>
              <div className="bg-slate-800 p-4 rounded-2xl rounded-tl-none flex gap-1">
                <span className="w-1.5 h-1.5 bg-slate-500 rounded-full animate-bounce [animation-delay:-0.3s]"></span>
                <span className="w-1.5 h-1.5 bg-slate-500 rounded-full animate-bounce [animation-delay:-0.15s]"></span>
                <span className="w-1.5 h-1.5 bg-slate-500 rounded-full animate-bounce"></span>
              </div>
            </div>
          )}
        </div>

        {/* Input area */}
        <div className="p-4 bg-slate-950/50 border-t border-slate-800">
          <form 
            className="flex gap-2"
            onSubmit={(e) => { e.preventDefault(); handleSend(); }}
          >
            <input 
              type="text" 
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about availability, revenue, or specific slots..."
              className="flex-1 bg-slate-800 border border-slate-700 rounded-2xl px-6 py-4 focus:outline-none focus:border-indigo-500 transition-all text-sm"
              disabled={isTyping}
            />
            <button 
              type="submit"
              disabled={!input.trim() || isTyping}
              className="bg-indigo-600 text-white p-4 rounded-2xl hover:bg-indigo-500 transition-all disabled:opacity-50 disabled:grayscale"
            >
              <Send size={20} />
            </button>
          </form>
        </div>
      </div>
    </motion.div>
  );
}

