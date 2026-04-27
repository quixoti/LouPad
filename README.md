# Virtual Game Controller

This project allows you to use your phone as a virtual Xbox 360 controller for your PC.

## Requirements

- **Windows PC**
- **ViGEmBus Driver**: You MUST have the [ViGEmBus driver](https://github.com/ViGEm/ViGEmBus/releases) installed on your PC for the virtual controller to work.
- **Node.js**: Installed on your PC.

## Setup & Running

### 1. Server (PC)
The server receives inputs from your phone and simulates the controller.

1. Open a terminal in the `server` directory.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the server:
   ```bash
   npm start
   ```
   The server will start on port `3001`.

### 2. Client (Phone)
The client provides the touch interface.

1. Open a terminal in the `client` directory.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the client:
   ```bash
   npm start
   ```
4. Find your PC's local IP address (e.g., `192.168.1.5`).
5. Open the URL shown in the terminal (usually `http://localhost:3000`) on your phone.
   - **Note**: You must use your PC's IP address instead of `localhost` on your phone (e.g., `http://192.168.1.5:3000`).
6. Enter your PC's IP address in the "Server IP" field on the phone and click "Connect".

## Troubleshooting

- **Controller not detected**: Ensure ViGEmBus driver is installed.
- **Cannot connect**: Ensure both phone and PC are on the same Wi-Fi network and that your PC's firewall allows traffic on ports `3000` (client) and `3001` (server).
