import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import mongoose from 'mongoose';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: '*',
  }
});

app.use(cors());
app.use(express.json());

const PORT = 3000;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/parkflow';

// --- MongoDB Schemas ---

const slotSchema = new mongoose.Schema({
  slotNumber: { type: String, required: true, unique: true },
  type: { type: String, enum: ['compact', 'standard', 'large'], required: true },
  status: { type: String, enum: ['available', 'occupied'], default: 'available' },
  gateDistances: { type: Map, of: Number }, // Distance from each entrance gate
  currentVehicle: {
    vehicleType: String,
    entryTime: Date,
    transactionId: String,
  }
});

const transactionSchema = new mongoose.Schema({
  slotNumber: String,
  vehicleType: String,
  entryTime: { type: Date, default: Date.now },
  exitTime: Date,
  fee: Number,
  status: { type: String, enum: ['active', 'completed'], default: 'active' }
});

const Slot = mongoose.model('Slot', slotSchema);
const Transaction = mongoose.model('Transaction', transactionSchema);

// --- In-Memory Fallback Storage ---
let slotsMemory: any[] = [];
let transactionsMemory: any[] = [];
let useMemoryDB = false;

// --- Database Connection & Initial Seeding ---

async function connectDB() {
  try {
    console.log('Attempting to connect to MongoDB...');
    // set timeout for connection
    const connPromise = mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 2000 });
    await connPromise;
    console.log('Connected to MongoDB');
    
    // Seed initial slots if empty
    const count = await Slot.countDocuments();
    if (count === 0) {
      const initialSlots = generateInitialSlots();
      await Slot.insertMany(initialSlots);
      console.log('Seed data inserted into MongoDB');
    }
  } catch (error) {
    console.warn('MongoDB connection failed. Falling back to In-Memory DB for preview.');
    useMemoryDB = true;
    slotsMemory = generateInitialSlots();
  }
}

function generateInitialSlots() {
  const initialSlots = [];
  const types: ('compact' | 'standard' | 'large')[] = ['compact', 'standard', 'large'];
  
  for (let i = 1; i <= 24; i++) {
    initialSlots.push({
      _id: new mongoose.Types.ObjectId(),
      slotNumber: `A${i}`,
      type: types[i % 3],
      status: 'available',
      gateDistances: {
        'Gate 1': Math.floor(Math.random() * 50) + 10,
        'Gate 2': Math.floor(Math.random() * 50) + 10,
      }
    });
  }
  return initialSlots;
}

connectDB();

// --- API Routes ---

// Get all slots for dashboard
app.get('/api/slots', async (req, res) => {
  try {
    if (useMemoryDB) {
      return res.json(slotsMemory);
    }
    const slots = await Slot.find();
    res.json(slots);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch slots' });
  }
});

// Allocate a slot based on vehicle type and entrance gate
app.post('/api/allocate', async (req, res) => {
  const { vehicleType, gate } = req.body;
  const typeMap: Record<string, string> = { 'Bike': 'compact', 'Car': 'standard', 'SUV': 'large', 'Truck': 'large' };
  const requiredType = typeMap[vehicleType] || 'standard';

  try {
    let bestSlot;
    if (useMemoryDB) {
      const available = slotsMemory.filter(s => s.status === 'available' && s.type === requiredType);
      if (available.length === 0) return res.status(404).json({ error: 'No available slots' });
      bestSlot = available.sort((a, b) => (a.gateDistances[gate] || 999) - (b.gateDistances[gate] || 999))[0];
      
      const transaction = { _id: new mongoose.Types.ObjectId(), slotNumber: bestSlot.slotNumber, vehicleType, entryTime: new Date(), status: 'active' };
      transactionsMemory.push(transaction);
      bestSlot.status = 'occupied';
      bestSlot.currentVehicle = { vehicleType, entryTime: transaction.entryTime, transactionId: transaction._id.toString() };
      io.emit('slotUpdate', bestSlot);
      return res.json({ success: true, slot: bestSlot.slotNumber, entryTime: transaction.entryTime, gate });
    }

    const slots = await Slot.find({ status: 'available', type: requiredType as any });
    if (slots.length === 0) return res.status(404).json({ error: 'No available slots' });
    bestSlot = [...slots].sort((a, b) => (a.gateDistances?.get(gate) || 999) - (b.gateDistances?.get(gate) || 999))[0];

    const transaction = new Transaction({ slotNumber: bestSlot.slotNumber, vehicleType, entryTime: new Date() });
    await transaction.save();

    const currentVehicle = { vehicleType, entryTime: transaction.entryTime, transactionId: transaction._id.toString() };
    await Slot.updateOne({ _id: bestSlot._id }, { status: 'occupied', currentVehicle });

    const updatedSlot = await Slot.findById(bestSlot._id);
    io.emit('slotUpdate', updatedSlot);

    res.json({ success: true, slot: bestSlot.slotNumber, entryTime: transaction.entryTime, gate });
  } catch (error) {
    res.status(500).json({ error: 'Allocation failed' });
  }
});

// Get total revenue
app.get('/api/revenue', async (req, res) => {
  try {
    if (useMemoryDB) {
      const total = transactionsMemory
        .filter(t => t.status === 'completed')
        .reduce((sum, t) => sum + (t.fee || 0), 0);
      return res.json({ totalRevenue: total });
    }
    const result = await Transaction.aggregate([
      { $match: { status: 'completed' } },
      { $group: { _id: null, total: { $sum: '$fee' } } }
    ]);
    res.json({ totalRevenue: result[0]?.total || 0 });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch revenue' });
  }
});

// Get all transactions (history)
app.get('/api/transactions', async (req, res) => {
  try {
    if (useMemoryDB) {
      return res.json([...transactionsMemory].sort((a, b) => b.entryTime.getTime() - a.entryTime.getTime()));
    }
    const transactions = await Transaction.find().sort({ entryTime: -1 }).limit(100);
    res.json(transactions);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch transactions' });
  }
});

// Get analytics data
app.get('/api/analytics', async (req, res) => {
  try {
    const data = useMemoryDB ? transactionsMemory : await Transaction.find();
    
    // Vehicle distribution
    const vehicleDist = data.reduce((acc: any, t: any) => {
      acc[t.vehicleType] = (acc[t.vehicleType] || 0) + 1;
      return acc;
    }, {});

    const vehicleChartData = Object.entries(vehicleDist).map(([name, value]) => ({ name, value }));

    // Revenue per vehicle type
    const revenueDist = data.filter((t: any) => t.status === 'completed').reduce((acc: any, t: any) => {
      acc[t.vehicleType] = (acc[t.vehicleType] || 0) + (t.fee || 0);
      return acc;
    }, {});

    const revenueChartData = Object.entries(revenueDist).map(([name, value]) => ({ name, value }));

    // Simple time-based allotments (last 24 slots of time)
    // In a real app we'd group by hour, here we just sample
    const timelineData = data.slice(-10).map((t: any) => ({
      time: new Date(t.entryTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      allotments: 1,
      fee: t.fee || 0
    }));

    res.json({
      vehicleChartData,
      revenueChartData,
      timelineData
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch analytics' });
  }
});

// Release a slot and calculate fees
app.post('/api/checkout', async (req, res) => {
  const { slotNumber } = req.body;

  try {
    if (useMemoryDB) {
      const slot = slotsMemory.find(s => s.slotNumber === slotNumber && s.status === 'occupied');
      if (!slot) return res.status(404).json({ error: 'Slot not found or already free' });
      const transaction = transactionsMemory.find(t => t._id.toString() === slot.currentVehicle.transactionId);
      
      const exitTime = new Date();
      const durationMinutes = Math.max(1, Math.ceil((exitTime.getTime() - new Date(transaction.entryTime).getTime()) / (1000 * 60)));
      const rates: any = { 'compact': 0.10, 'standard': 0.20, 'large': 0.30 }; // Per minute rates
      const fee = parseFloat((durationMinutes * (rates[slot.type] || 0.20)).toFixed(2));

      // Update memory transaction
      transaction.exitTime = exitTime;
      transaction.fee = fee;
      transaction.status = 'completed';

      slot.status = 'available';
      slot.currentVehicle = undefined;
      io.emit('slotUpdate', slot);

      return res.json({ success: true, slotNumber, entryTime: transaction.entryTime, exitTime, durationMinutes, fee });
    }

    const slot = await Slot.findOne({ slotNumber, status: 'occupied' });
    if (!slot) return res.status(404).json({ error: 'Slot not found' });
    const transaction = await Transaction.findById(slot.currentVehicle?.transactionId);
    if (!transaction) return res.status(404).json({ error: 'Transaction not found' });

    const exitTime = new Date();
    const durationMinutes = Math.max(1, Math.ceil((exitTime.getTime() - transaction.entryTime.getTime()) / (1000 * 60)));
    const rates: any = { 'compact': 0.10, 'standard': 0.20, 'large': 0.30 }; // Per minute rates
    const fee = parseFloat((durationMinutes * (rates[slot.type] || 0.20)).toFixed(2));

    transaction.exitTime = exitTime;
    transaction.fee = fee;
    transaction.status = 'completed';
    await transaction.save();

    slot.status = 'available';
    slot.currentVehicle = undefined;
    await slot.save();
    io.emit('slotUpdate', slot);

    res.json({ success: true, slotNumber, entryTime: transaction.entryTime, exitTime, durationMinutes, fee });
  } catch (error) {
    res.status(500).json({ error: 'Checkout failed' });
  }
});

// --- Vite Integration & Production Serving ---

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running at http://localhost:${PORT}`);
  });
}

startServer();
