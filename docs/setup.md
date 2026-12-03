# NetMeet Deployment Guide (Localhost -> LAN -> Internet VPS)

## Phase 1: Localhost Development
1. Install Node packages:
   ```bash
   npm install
   ```
2. Start the unified server (runs Express, Vite, Python TCP `:9001`, and Python UDP `:9002`):
   ```bash
   npm run dev
   ```
3. Open `http://localhost:3000` in two separate browser tabs (or normal + incognito window).
   - Browsers treat `http://localhost` as a secure origin, so `getUserMedia()` camera/mic works without HTTPS.

## Phase 2: Local Area Network (Two Laptops on Same Wi-Fi)
1. Find the host laptop's LAN IPv4 address:
   - Linux/macOS: `ip addr` or `ifconfig` (e.g. `192.168.1.42`)
   - Windows: `ipconfig`
2. Ensure firewall allows incoming TCP `3000`, TCP `9001`, and UDP `9002`:
   ```bash
   sudo ufw allow 3000/tcp
   sudo ufw allow 9001/tcp
   sudo ufw allow 9002/udp
   ```
3. Note on Camera/Mic over LAN IP: Browsers block `getUserMedia()` on `http://192.168.x.x` unless served over HTTPS or whitelisted during lab testing in Chrome (`chrome://flags/#unsafely-treat-insecure-origin-as-secure`). For normal users, always use HTTPS (Phase 3).

## Phase 3: Internet Deployment on a Linux VPS
> **Important:** Free serverless/PaaS tiers often block raw long-lived TCP/UDP ports (`9001`/`9002`). Use a standard Linux VPS (Ubuntu 22.04/24.04 on DigitalOcean, Hetzner, Oracle Cloud Free Tier, or AWS EC2).

### 1. Firewall Configuration (UFW)
```bash
sudo ufw allow 22/tcp     # SSH
sudo ufw allow 80/tcp     # HTTP (Let's Encrypt challenge)
sudo ufw allow 443/tcp    # HTTPS + WebSocket Secure (WSS)
sudo ufw allow 9001/tcp   # Direct Python TCP socket (optional external CLI tests)
sudo ufw allow 9002/udp   # Direct Python UDP socket (optional external CLI tests)
sudo ufw enable
```

### 2. Environment Variables (`.env`)
```env
PORT=3000
NETMEET_HOST=0.0.0.0
NETMEET_PUBLIC_IP=YOUR_VPS_PUBLIC_IP
TCP_HOST=127.0.0.1
TCP_PORT=9001
UDP_HOST=127.0.0.1
UDP_PORT=9002
VITE_STUN_URL=stun:stun.l.google.com:19302
```

### 3. Build & Run
```bash
npm install
npm run build
NODE_ENV=production npm start
```

### 4. HTTPS Reverse Proxy (Nginx + Certbot)
Browsers **require HTTPS** outside `localhost` for camera & microphone permissions.
```nginx
server {
    server_name meet.yourdomain.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```
Enable TLS with Certbot:
```bash
sudo certbot --nginx -d meet.yourdomain.com
```

### 5. Optional TURN Server (`coturn`) for Strict Firewalls
If peers behind symmetric NAT fail to connect:
```bash
sudo apt install coturn -y
# Open UDP/TCP 3478 and relay ports 49152-65535/udp
```
Set `VITE_TURN_URL=turn:meet.yourdomain.com:3478`, `VITE_TURN_USERNAME`, and `VITE_TURN_CREDENTIAL` before running `npm run build`.
