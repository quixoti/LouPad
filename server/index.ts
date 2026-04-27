import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const vigem = require('vigemclient');
const { Server } = require('socket.io');
const os = require('os');

const ClientClass = typeof vigem === 'function' ? vigem : vigem.ViGEmClient;
const client = new ClientClass();

try {
  const err = client.connect();
  if (err) throw new Error(err);
  console.log('ViGEmBus connected!');
} catch (e) {
  console.error("Failed to setup ViGEmBus. Is it installed?", e);
  process.exit(1);
}

const MAX_PLAYERS = 4;
const PLAYER_COLORS = ['#4CAF50', '#f44336', '#2196F3', '#FFEB3B'];
const controllers: any[] = new Array(MAX_PLAYERS).fill(null);
const socketToPlayerMap = new Map<string, number>();
const playerInputs = new Array(MAX_PLAYERS).fill(null).map(() => ({ x: 0, y: 0, buttons: [] as string[] }));

function getLocalIp() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return '127.0.0.1';
}

const SERVER_IP = getLocalIp();

function getController(index: number) {
  if (index < 0 || index >= MAX_PLAYERS) return null;
  if (!controllers[index]) {
    try {
      const controller = client.createX360Controller();
      controller.connect();
      controllers[index] = controller;
      console.log(`[System] Virtual Controller for Player ${index + 1} initialized.`);
    } catch (e) {
      console.error(`[Error] Failed to connect controller for Player ${index + 1}:`, e);
      return null;
    }
  }
  return controllers[index];
}

const io = new Server(3001, {
  cors: { origin: "*", methods: ["GET", "POST"] },
  transports: ['websocket', 'polling'],
  allowEIO3: true,
  // Nagle's Algorithm Fix: Enable noDelay
  noDelay: true
});

let lastAdminBroadcast = 0;
const ADMIN_BROADCAST_THROTTLE = 100; // ms

function broadcastAdminState(force = false) {
  const now = Date.now();
  if (!force && now - lastAdminBroadcast < ADMIN_BROADCAST_THROTTLE) return;
  lastAdminBroadcast = now;

  const state = [];
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const socketId = Array.from(socketToPlayerMap.entries()).find(([id, idx]) => idx === i)?.[0];
    const socket = socketId ? io.sockets.sockets.get(socketId) : null;
    state.push({
      playerIndex: i + 1,
      connected: !!socketId,
      socketId: socketId || null,
      ip: socket ? socket.handshake.address.replace('::ffff:', '') : null,
      lastInput: playerInputs[i],
      color: PLAYER_COLORS[i]
    });
  }
  // Switch to Volatile Emissions for admin updates
  io.volatile.emit('admin_update', { players: state, serverIp: SERVER_IP });
}

const BUTTON_ID_MAP = [
  'A', 'B', 'X', 'Y', 'LB', 'RB', 'START', 'BACK',
  'DPAD_UP', 'DPAD_DOWN', 'DPAD_LEFT', 'DPAD_RIGHT'
];

io.on('connection', (socket: any) => {
  console.log(`[Connect] Socket ${socket.id} connected`);

  socket.on('admin_join', () => {
    console.log(`[Admin] Socket ${socket.id} joined as admin`);
    broadcastAdminState(true);
  });

  socket.on('join', () => {
    const occupiedSlots = Array.from(socketToPlayerMap.values());
    let playerIndex = -1;
    for (let i = 0; i < MAX_PLAYERS; i++) {
      if (!occupiedSlots.includes(i)) {
        playerIndex = i;
        break;
      }
    }

    if (playerIndex === -1) {
      socket.emit('error_msg', 'Server is full (Max 4 players)');
      return;
    }

    socketToPlayerMap.set(socket.id, playerIndex);
    const controller = getController(playerIndex);
    
    if (!controller) {
      socketToPlayerMap.delete(socket.id);
      socket.emit('error_msg', 'Failed to initialize controller');
      return;
    }

    console.log(`[Join] ID ${socket.id} assigned to Player ${playerIndex + 1}`);
    socket.emit('player_assigned', {
      num: playerIndex + 1,
      color: PLAYER_COLORS[playerIndex]
    });
    
    broadcastAdminState(true);
  });

  socket.on('input', (data: any) => {
    const playerIndex = socketToPlayerMap.get(socket.id);
    if (playerIndex === undefined) return;
    const controller = controllers[playerIndex];
    if (!controller) return;

    try {
      let x, y;
      if (data instanceof Float32Array || Buffer.isBuffer(data)) {
        // Binary handling
        const view = data instanceof Float32Array ? data : new Float32Array(data.buffer, data.byteOffset, data.byteLength / 4);
        x = view[0];
        y = view[1];
      } else {
        x = data.x;
        y = data.y;
      }

      x = Math.max(-1, Math.min(1, x || 0));
      y = Math.max(-1, Math.min(1, y || 0));
      controller._axes.leftX.setValue(x);
      controller._axes.leftY.setValue(y);
      playerInputs[playerIndex].x = parseFloat(x.toFixed(2));
      playerInputs[playerIndex].y = parseFloat(y.toFixed(2));
      broadcastAdminState();
    } catch (err) {}
  });

  socket.on('button', (data: any) => {
    const playerIndex = socketToPlayerMap.get(socket.id);
    if (playerIndex === undefined) return;
    const controller = controllers[playerIndex];
    if (!controller) return;

    try {
      let buttonName, value;
      if (data instanceof Float32Array || Buffer.isBuffer(data)) {
        const view = data instanceof Float32Array ? data : new Float32Array(data.buffer, data.byteOffset, data.byteLength / 4);
        buttonName = BUTTON_ID_MAP[Math.round(view[0])];
        value = view[1] > 0.5;
      } else {
        buttonName = data.button;
        value = data.value;
      }

      if (!buttonName) return;

      const buttonMap: { [key: string]: string } = {
        'A': 'A', 'B': 'B', 'X': 'X', 'Y': 'Y',
        'LB': 'LEFT_SHOULDER', 'RB': 'RIGHT_SHOULDER',
        'START': 'START', 'BACK': 'BACK',
      };

      if (buttonName.startsWith('DPAD_')) {
        const val = value ? 1 : 0;
        if (buttonName === 'DPAD_UP') controller._axes.dpadVert.setValue(val);
        if (buttonName === 'DPAD_DOWN') controller._axes.dpadVert.setValue(-val);
        if (buttonName === 'DPAD_LEFT') controller._axes.dpadHorz.setValue(-val);
        if (buttonName === 'DPAD_RIGHT') controller._axes.dpadHorz.setValue(val);
      } else {
        const internalName = buttonMap[buttonName];
        if (internalName && controller._buttons[internalName]) {
          controller._buttons[internalName].setValue(!!value);
        }
      }

      const currentButtons = playerInputs[playerIndex].buttons;
      if (value) {
        if (!currentButtons.includes(buttonName)) currentButtons.push(buttonName);
      } else {
        playerInputs[playerIndex].buttons = currentButtons.filter(b => b !== buttonName);
      }
      broadcastAdminState(true);
    } catch (err) {}
  });

  socket.on('disconnect', () => {
    const pIdx = socketToPlayerMap.get(socket.id);
    if (pIdx !== undefined) {
      socketToPlayerMap.delete(socket.id);
      playerInputs[pIdx] = { x: 0, y: 0, buttons: [] };
      if (controllers[pIdx]) controllers[pIdx].resetInputs();
      broadcastAdminState();
    }
  });
});

console.log(`Server listening on port 3001. Local IP: ${SERVER_IP}`);
