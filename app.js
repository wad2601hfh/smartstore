const API_URL = 'api.php';

// State
let currentRole = 'buyer';
let currentRequestId = null;
let currentRequestText = "";
let pollInterval = null;
let sellerInterval = null;
let userAvgHabit = 50000;
let renderedRequestIds = new Set();
let lastOffersJSON = "";

// --- 1. INITIALIZATION ---
loadGlobalMenu();

function toggleRole() {
    const btn = document.getElementById('toggle-role-btn');
    const buyerView = document.getElementById('buyer-view');
    const sellerContainer = document.getElementById('seller-container');

    if (currentRole === 'buyer') {
        currentRole = 'seller';
        btn.innerText = "Back to Buyer";
        btn.classList.replace('role-btn', 'bg-white/10');
        
        buyerView.classList.add('hidden');
        sellerContainer.classList.remove('hidden');
        sellerContainer.classList.add('flex');

        if (pollInterval) clearInterval(pollInterval);
        startSellerPolling();
    } else {
        currentRole = 'buyer';
        btn.innerText = "Switch to Seller";
        btn.classList.replace('bg-white/10', 'role-btn');
        
        sellerContainer.classList.add('hidden');
        sellerContainer.classList.remove('flex');
        buyerView.classList.remove('hidden');
        
        stopSellerPolling();
        if (currentRequestId) pollInterval = setInterval(fetchOffers, 2000);
        
        const chatArea = document.getElementById('chat-area');
        chatArea.scrollTop = chatArea.scrollHeight;
    }
}

// --- 2. GLOBAL MENU (Mock) ---
async function loadGlobalMenu() {
    // Kept empty to match previous request of removing default menu
}

// --- 3. BUYER LOGIC ---
async function sendRequest() {
    const input = document.getElementById('user-input');
    const text = input.value.trim();
    if (!text) return;
    
    addMessage(text, 'user');
    input.value = '';
    currentRequestText = text;
    lastOffersJSON = "";

    const fd = new FormData();
    fd.append('action', 'create_request');
    fd.append('description', text);
    
    const res = await fetch(API_URL, { method: 'POST', body: fd });
    const data = await res.json();
    if (data.status === 'success') {
        currentRequestId = data.request_id;
        document.getElementById('finish-btn-container').classList.remove('hidden'); 
        setTimeout(() => addMessage("Searching... Waiting for sellers...", 'bot'), 500);
        
        fetchHabit();
        if(pollInterval) clearInterval(pollInterval);
        pollInterval = setInterval(fetchOffers, 2000);
    }
}

async function closeRequest() {
    if(!currentRequestId) return;
    
    const fd = new FormData();
    fd.append('action', 'close_request');
    fd.append('request_id', currentRequestId);
    await fetch(API_URL, { method: 'POST', body: fd });

    if(pollInterval) clearInterval(pollInterval);
    currentRequestId = null;
    document.getElementById('finish-btn-container').classList.add('hidden');
    addMessage("✅ Request Closed. Happy Eating!", 'bot');
    
    const oldContainer = document.getElementById('offer-container');
    if(oldContainer) oldContainer.remove();
}

async function fetchHabit() {
    try {
        const res = await fetch(`${API_URL}?action=get_habits`);
        const data = await res.json();
        if(data.avg_price) userAvgHabit = parseInt(data.avg_price);
    } catch(e) {}
}

async function fetchOffers() {
    if (!currentRequestId) return;
    const res = await fetch(`${API_URL}?action=get_offers&request_id=${currentRequestId}`);
    const offers = await res.json();
    
    const newJSON = JSON.stringify(offers);
    if (newJSON !== lastOffersJSON) {
        renderAuction(offers);
        lastOffersJSON = newJSON;
    }
}

function renderAuction(offers) {
    const chatArea = document.getElementById('chat-area');
    
    const oldContainer = document.getElementById('offer-container');
    if(oldContainer) oldContainer.remove();

    if (offers.length === 0) return;

    const isCheap = currentRequestText.toLowerCase().includes('cheap');
    offers.sort((a, b) => isCheap ? a.price - b.price : Math.abs(a.price - userAvgHabit) - Math.abs(b.price - userAvgHabit));
    const topOffers = offers.slice(0, 3); 

    const container = document.createElement('div');
    container.id = 'offer-container';
    container.className = 'bot-msg message-bubble w-full';
    let html = `<div class="font-bold text-emerald-400 mb-2 border-b border-white/10 pb-1 flex justify-between">
                    <span>${isCheap ? '💰 Cheapest' : '✨ Matches'}</span>
                </div>`;

    topOffers.forEach(offer => {
        const waLink = `https://wa.me/${offer.contact.replace(/\D/g,'')}?text=I want ${offer.product_name}`;
        html += `
        <div class="auction-card flex justify-between items-center mb-2 last:mb-0">
            <div>
                <div class="font-bold text-white text-sm">${offer.product_name}</div>
                <div class="text-[10px] text-gray-400 uppercase tracking-wide">${offer.seller_name}</div>
                <div class="text-emerald-400 font-bold">Rp ${parseInt(offer.price).toLocaleString()}</div>
            </div>
            <a href="${waLink}" target="_blank" class="bg-emerald-500 text-black text-xs font-bold px-3 py-1.5 rounded-lg hover:bg-emerald-400 transition shadow-lg shadow-emerald-500/20">
                Order
            </a>
        </div>`;
    });

    container.innerHTML = html;
    chatArea.appendChild(container);
    chatArea.scrollTop = chatArea.scrollHeight;
}

function addMessage(text, type) {
    const chatArea = document.getElementById('chat-area');
    const div = document.createElement('div');
    div.className = `message-bubble ${type === 'user' ? 'user-msg' : 'bot-msg'}`;
    div.innerHTML = text;
    chatArea.appendChild(div);
    chatArea.scrollTop = chatArea.scrollHeight;
}

// --- 4. SELLER LOGIC (UPDATED: Handle Removals) ---
function startSellerPolling() {
    loadSellerRequests();
    if(sellerInterval) clearInterval(sellerInterval);
    sellerInterval = setInterval(loadSellerRequests, 2000);
}
function stopSellerPolling() { if(sellerInterval) clearInterval(sellerInterval); }

async function loadSellerRequests() {
    try {
        const res = await fetch(`${API_URL}?action=get_requests`);
        const requests = await res.json();
        const list = document.getElementById('seller-requests');

        if(requests.length > 0 && list.innerHTML.includes('Scanning')) list.innerHTML = '';

        // 1. Collect IDs currently on server
        const serverIds = new Set(requests.map(r => parseInt(r.id)));

        // 2. Remove items from DOM that are no longer on server
        renderedRequestIds.forEach(id => {
            if (!serverIds.has(id)) {
                const element = document.getElementById(`request-${id}`);
                if (element) {
                    element.classList.add('opacity-0', 'scale-95'); // Fade out effect
                    setTimeout(() => element.remove(), 300);
                }
                renderedRequestIds.delete(id);
            }
        });

        // 3. Add NEW items
        requests.forEach(req => {
            const reqId = parseInt(req.id);
            if (!renderedRequestIds.has(reqId)) {
                const card = document.createElement('div');
                card.id = `request-${reqId}`; // ID needed for removal later
                card.className = "bg-gray-800/40 border border-white/10 p-5 rounded-xl shadow-lg animate-fade backdrop-blur-sm transition-all duration-300";
                card.innerHTML = `
                    <div class="mb-4 flex justify-between items-start">
                        <div>
                            <span class="text-[10px] font-bold text-emerald-400 uppercase tracking-wider bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">REQUEST</span>
                            <p class="font-bold text-white text-xl mt-1">"${req.description}"</p>
                            <p class="text-xs text-gray-400 mt-1">From: ${req.buyer_name}</p>
                        </div>
                    </div>
                    
                    <form onsubmit="submitOffer(event, ${req.id})" class="text-sm space-y-3">
                        <div class="grid grid-cols-2 gap-3">
                            <div>
                                <label class="form-label">Shop Name</label>
                                <div class="flex items-center bg-black/20 rounded-lg border border-white/5 px-2">
                                    <i class="fas fa-store text-gray-500 text-xs"></i>
                                    <input name="seller" required class="form-input bg-transparent border-none focus:ring-0">
                                </div>
                            </div>
                            <div>
                                <label class="form-label">Product</label>
                                <div class="flex items-center bg-black/20 rounded-lg border border-white/5 px-2">
                                    <i class="fas fa-box text-gray-500 text-xs"></i>
                                    <input name="product" required class="form-input bg-transparent border-none focus:ring-0">
                                </div>
                            </div>
                        </div>
                        <div class="grid grid-cols-2 gap-3">
                            <div>
                                <label class="form-label">Price (Rp)</label>
                                <div class="flex items-center bg-black/20 rounded-lg border border-white/5 px-2">
                                    <i class="fas fa-tag text-gray-500 text-xs"></i>
                                    <input name="price" type="number" required class="form-input bg-transparent border-none focus:ring-0">
                                </div>
                            </div>
                            <div>
                                <label class="form-label">WhatsApp</label>
                                <div class="flex items-center bg-black/20 rounded-lg border border-white/5 px-2">
                                    <i class="fab fa-whatsapp text-gray-500 text-xs"></i>
                                    <input name="contact" placeholder="628..." required class="form-input bg-transparent border-none focus:ring-0">
                                </div>
                            </div>
                        </div>
                        <button type="submit" class="action-btn w-full py-2.5 shadow-lg shadow-emerald-500/20 mt-2">
                            Send Offer <i class="fas fa-paper-plane ml-1"></i>
                        </button>
                    </form>
                `;
                list.prepend(card);
                renderedRequestIds.add(reqId);
            }
        });
        
        // Show empty state if everything was deleted
        if (requests.length === 0) {
             list.innerHTML = `
                <div class="text-center text-gray-500 mt-20 flex flex-col items-center">
                    <i class="fas fa-radar fa-2x animate-pulse mb-3 text-emerald-500"></i>
                    <p class="text-sm">Scanning for buyers...</p>
                </div>`;
        }

    } catch(e) {}
}

async function submitOffer(e, reqId) {
    e.preventDefault();
    const fd = new FormData(e.target);
    fd.append('action', 'add_offer');
    fd.append('request_id', reqId);
    
    if(!fd.has('seller_name')) fd.append('seller_name', fd.get('seller'));
    if(!fd.has('product_name')) fd.append('product_name', fd.get('product'));

    try {
        await fetch(API_URL, { method: 'POST', body: fd });
        const btn = e.target.querySelector('button');
        const oldText = btn.innerHTML;
        btn.innerHTML = "Offer Sent! <i class='fas fa-check'></i>";
        btn.classList.add('bg-gray-600', 'cursor-not-allowed');
        setTimeout(() => { 
            btn.innerHTML = oldText; 
            btn.classList.remove('bg-gray-600', 'cursor-not-allowed'); 
        }, 2000);
        e.target.reset();
    } catch(e) {}
}