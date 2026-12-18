// LocalStorage-backed POS API engine for fully offline execution (no internet/backend required).

export const BACKEND_BASE = "http://localhost:8080";
const HEALTH_TIMEOUT_MS = 2000;

export async function checkBackendHealth() {
  return true; // Always healthy in local offline mode
}

import { emitServerEvent } from "./serverEvents";

// --- LocalStorage Seed & Helpers ---
const STORAGE_KEYS = {
  CATEGORIES: "pos_local_categories",
  PRODUCTS: "pos_local_products",
  STAFF: "pos_local_staff",
  ORDERS: "pos_local_orders",
  VOID_TICKETS: "pos_local_void_tickets",
  SHIFTS: "pos_local_shifts",
  ATTENDANCE: "pos_local_attendance",
  PREFERENCES: "pos_local_preferences",
  SESSION: "pos_staff_session",
  MENU_SESSION: "pos_menu_session",
};

function getStore(key, fallback) {
  try {
    const val = localStorage.getItem(key);
    if (!val) {
      localStorage.setItem(key, JSON.stringify(fallback));
      return fallback;
    }
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

function setStore(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {}
}

// Initialize default seed data if empty
function seedLocalData() {
  getStore(STORAGE_KEYS.CATEGORIES, [
    { id: 1, name: "Coffee", categoryType: "DRINK", displayOrder: 1 },
    { id: 2, name: "Non-Coffee", categoryType: "DRINK", displayOrder: 2 },
    { id: 3, name: "Pastries", categoryType: "PASTRY", displayOrder: 3 },
    { id: 4, name: "Snacks", categoryType: "FOOD", displayOrder: 4 },
  ]);

  getStore(STORAGE_KEYS.PRODUCTS, [
    { id: 1, name: "Caramel Macchiato", price: 150, categoryId: 1, category: { id: 1, name: "Coffee", categoryType: "DRINK" }, description: "Sweet espresso with creamy milk and caramel drizzle", inStock: true, active: true, stock: 999, image: "" },
    { id: 2, name: "Spanish Latte", price: 140, categoryId: 1, category: { id: 1, name: "Coffee", categoryType: "DRINK" }, description: "Rich espresso with condensed milk", inStock: true, active: true, stock: 999, image: "" },
    { id: 3, name: "Matcha Latte", price: 160, categoryId: 2, category: { id: 2, name: "Non-Coffee", categoryType: "DRINK" }, description: "Ceremonial grade Japanese green tea with milk", inStock: true, active: true, stock: 999, image: "" },
    { id: 4, name: "Dark Chocolate", price: 150, categoryId: 2, category: { id: 2, name: "Non-Coffee", categoryType: "DRINK" }, description: "Rich cocoa with steamed milk", inStock: true, active: true, stock: 999, image: "" },
    { id: 5, name: "Butter Croissant", price: 95, categoryId: 3, category: { id: 3, name: "Pastries", categoryType: "PASTRY" }, description: "Flaky, buttery French pastry baked fresh daily", inStock: true, active: true, stock: 20, image: "" },
    { id: 6, name: "Blueberry Cheesecake", price: 180, categoryId: 3, category: { id: 3, name: "Pastries", categoryType: "PASTRY" }, description: "Creamy cheesecake with sweet blueberry compote", inStock: true, active: true, stock: 15, image: "" },
    { id: 7, name: "Club Sandwich", price: 210, categoryId: 4, category: { id: 4, name: "Snacks", categoryType: "FOOD" }, description: "Triple-decker sandwich with chicken, bacon, and egg", inStock: true, active: true, stock: 999, image: "" },
  ]);

  getStore(STORAGE_KEYS.STAFF, [
    { id: 1, name: "Admin", role: "ADMIN", pin: "1234" },
    { id: 2, name: "Cashier", role: "CASHIER", pin: "1234" },
    { id: 3, name: "Barista", role: "BARISTA", pin: "1234" },
    { id: 4, name: "Manager", role: "MANAGER", pin: "1234" },
  ]);

  getStore(STORAGE_KEYS.ORDERS, []);
  getStore(STORAGE_KEYS.VOID_TICKETS, []);
  getStore(STORAGE_KEYS.SHIFTS, []);
  getStore(STORAGE_KEYS.ATTENDANCE, []);
  getStore(STORAGE_KEYS.PREFERENCES, { theme: "light", compactView: false });
}

seedLocalData();

// --- Simulated Local Request Handler ---
async function request(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  let body = null;
  if (options.body) {
    try {
      body = typeof options.body === "string" ? JSON.parse(options.body) : options.body;
    } catch {
      body = options.body;
    }
  }

  // Simulate network latency for realism
  await new Promise((r) => setTimeout(r, 80));

  // --- HEALTH ---
  if (path === "/health") {
    return { status: "UP" };
  }

  // --- STAFF AUTH ---
  if (path === "/staff-users/login" && method === "POST") {
    const staffList = getStore(STORAGE_KEYS.STAFF, []);
    const found = staffList.find(
      (s) => s.name.toLowerCase() === (body?.name || "").trim().toLowerCase() && s.pin === (body?.pin || "")
    );
    if (!found) {
      const err = new Error("Invalid staff name or PIN.");
      err.status = 401;
      throw err;
    }
    const sessionObj = {
      id: found.id,
      name: found.name,
      role: found.role,
      token: "local-token-" + found.id,
    };
    setStore(STORAGE_KEYS.SESSION, sessionObj);
    return sessionObj;
  }

  if (path === "/staff-users/staff-session" && method === "GET") {
    const sessionObj = getStore(STORAGE_KEYS.SESSION, null);
    if (!sessionObj) {
      const err = new Error("Unauthorized");
      err.status = 401;
      throw err;
    }
    return sessionObj;
  }

  if (path === "/staff-users/staff-logout" && method === "POST") {
    localStorage.removeItem(STORAGE_KEYS.SESSION);
    return null;
  }

  if (path === "/staff-users" && method === "GET") {
    return getStore(STORAGE_KEYS.STAFF, []);
  }

  if (path === "/staff-users/preferences") {
    if (method === "PUT") {
      setStore(STORAGE_KEYS.PREFERENCES, body);
      return body;
    }
    return getStore(STORAGE_KEYS.PREFERENCES, { theme: "light", compactView: false });
  }

  if (path === "/staff-users/change-pin" && method === "POST") {
    const session = getStore(STORAGE_KEYS.SESSION, null);
    if (!session) throw new Error("Unauthorized");
    const staffList = getStore(STORAGE_KEYS.STAFF, []);
    const user = staffList.find((s) => s.id === session.id);
    if (!user || user.pin !== body?.oldPin) {
      throw new Error("Incorrect current PIN.");
    }
    user.pin = body.newPin;
    setStore(STORAGE_KEYS.STAFF, staffList);
    return { success: true };
  }

  // --- CATEGORIES ---
  if (path === "/categories") {
    const cats = getStore(STORAGE_KEYS.CATEGORIES, []);
    if (method === "GET") return cats;
    if (method === "POST") {
      const newCat = { id: Date.now(), name: body.name, categoryType: body.categoryType || "DRINK", displayOrder: cats.length + 1 };
      cats.push(newCat);
      setStore(STORAGE_KEYS.CATEGORIES, cats);
      return newCat;
    }
  }

  if (path.startsWith("/categories/")) {
    const id = Number(path.split("/")[2]);
    const cats = getStore(STORAGE_KEYS.CATEGORIES, []);
    if (method === "PUT") {
      const idx = cats.findIndex((c) => c.id === id);
      if (idx !== -1) {
        cats[idx] = { ...cats[idx], ...body };
        setStore(STORAGE_KEYS.CATEGORIES, cats);
        return cats[idx];
      }
    }
    if (method === "DELETE") {
      const filtered = cats.filter((c) => c.id !== id);
      setStore(STORAGE_KEYS.CATEGORIES, filtered);
      return null;
    }
  }

  if (path === "/categories/order" && method === "PUT") {
    return null;
  }

  // --- PRODUCTS ---
  if (path.startsWith("/products")) {
    const products = getStore(STORAGE_KEYS.PRODUCTS, []);
    const categories = getStore(STORAGE_KEYS.CATEGORIES, []);
    const catMap = new Map(categories.map((c) => [Number(c.id), c]));

    const enrichedProducts = products.map((p) => {
      const category = p.category || catMap.get(Number(p.categoryId)) || { id: p.categoryId || 1, name: "General", categoryType: "DRINK" };
      const stock = p.stock ?? (p.inStock === false ? 0 : 999);
      return {
        ...p,
        stock,
        active: p.active !== false,
        inStock: stock > 0,
        category,
      };
    });

    if (method === "GET") {
      const urlObj = new URL("http://localhost" + path);
      const search = (urlObj.searchParams.get("search") || "").toLowerCase();
      const catId = urlObj.searchParams.get("categoryId");

      return enrichedProducts.filter((p) => {
        const matchSearch = !search || p.name.toLowerCase().includes(search) || (p.description && p.description.toLowerCase().includes(search));
        const matchCat = !catId || String(p.categoryId) === String(catId) || String(p.category?.id) === String(catId);
        return matchSearch && matchCat;
      });
    }
    if (method === "POST") {
      const catId = Number(body.categoryId || 1);
      const cat = catMap.get(catId) || { id: catId, name: "General", categoryType: "DRINK" };
      const newProd = {
        id: Date.now(),
        name: body.name,
        price: Number(body.price || 0),
        categoryId: catId,
        category: cat,
        description: body.description || "",
        inStock: body.inStock !== false,
        image: body.image || "",
      };
      products.push(newProd);
      setStore(STORAGE_KEYS.PRODUCTS, products);
      return newProd;
    }
  }

  if (path.match(/^\/products\/\d+$/)) {
    const id = Number(path.split("/")[2]);
    const products = getStore(STORAGE_KEYS.PRODUCTS, []);
    if (method === "PUT") {
      const idx = products.findIndex((p) => p.id === id);
      if (idx !== -1) {
        products[idx] = { ...products[idx], ...body, price: Number(body.price ?? products[idx].price) };
        setStore(STORAGE_KEYS.PRODUCTS, products);
        return products[idx];
      }
    }
    if (method === "DELETE") {
      const filtered = products.filter((p) => p.id !== id);
      setStore(STORAGE_KEYS.PRODUCTS, filtered);
      return null;
    }
  }

  // --- ORDERS ---
  if (path.startsWith("/orders")) {
    const orders = getStore(STORAGE_KEYS.ORDERS, []);
    if (path === "/orders/dashboard") {
      const awaitingPayment = orders.filter((o) => o.status === "PENDING_PAYMENT").length;
      const inBaristaQueue = orders.filter((o) => o.status === "PAID" || o.status === "READY").length;
      const completedToday = orders.filter((o) => o.status === "COMPLETED").length;
      const totalSalesToday = orders.filter((o) => o.status === "COMPLETED" || o.status === "PAID" || o.status === "READY").reduce((sum, o) => sum + (o.totalAmount || 0), 0);
      return { awaitingPayment, inBaristaQueue, completedToday, totalSalesToday };
    }

    if (path.startsWith("/orders/summary")) {
      const orders = getStore(STORAGE_KEYS.ORDERS, []);
      const urlObj = new URL("http://localhost" + path);
      const startDate = urlObj.searchParams.get("startDate");
      const endDate = urlObj.searchParams.get("endDate");
      const date = urlObj.searchParams.get("date");

      let filteredOrders = orders;
      if (startDate && endDate) {
        filteredOrders = orders.filter((o) => {
          const d = (o.createdAt || "").slice(0, 10);
          return d >= startDate && d <= endDate;
        });
      } else if (date) {
        filteredOrders = orders.filter((o) => (o.createdAt || "").slice(0, 10) === date);
      }

      const paidOrCompleted = filteredOrders.filter((o) => o.status === "PAID" || o.status === "READY" || o.status === "COMPLETED");
      const grossSalesTotal = paidOrCompleted.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
      const totalPaidOrders = paidOrCompleted.length;

      const cashOrders = paidOrCompleted;
      const cashSalesTotal = cashOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
      const cashOrdersCount = cashOrders.length;

      const onlineOrders = [];
      const onlineSalesTotal = 0;
      const onlineOrdersCount = 0;

      const completedOrders = filteredOrders.filter((o) => o.status === "COMPLETED").length;
      const awaitingBaristaOrders = filteredOrders.filter((o) => o.status === "PAID" || o.status === "READY").length;
      const pendingPaymentOrders = filteredOrders.filter((o) => o.status === "PENDING_PAYMENT").length;
      const voidedOrExpiredOrders = filteredOrders.filter((o) => o.status === "VOIDED" || o.status === "EXPIRED").length;

      const itemMap = {};
      paidOrCompleted.forEach((o) => {
        const items = o.items || o.orderItems || [];
        items.forEach((item) => {
          const name = item.name || item.productName || "Item";
          const qty = Number(item.quantity || 1);
          const rev = Number(item.price || 0) * qty;
          if (!itemMap[name]) {
            itemMap[name] = { productName: name, quantitySold: 0, revenue: 0 };
          }
          itemMap[name].quantitySold += qty;
          itemMap[name].revenue += rev;
        });
      });

      const topItems = Object.values(itemMap).sort((a, b) => b.revenue - a.revenue);

      return {
        grossSalesTotal,
        totalPaidOrders,
        cashSalesTotal,
        cashOrdersCount,
        onlineSalesTotal,
        onlineOrdersCount,
        completedOrders,
        awaitingBaristaOrders,
        pendingPaymentOrders,
        voidedOrExpiredOrders,
        topItems,
        totalOrders: filteredOrders.length,
        totalSales: grossSalesTotal,
        date: date || new Date().toISOString().slice(0, 10),
      };
    }

    if (path === "/orders/cleanup-unpaid" && method === "POST") {
      const active = orders.filter((o) => o.status !== "PENDING_PAYMENT");
      setStore(STORAGE_KEYS.ORDERS, active);
      return null;
    }

    if (method === "GET") {
      const urlObj = new URL("http://localhost" + path);
      const status = urlObj.searchParams.get("status");
      if (status) {
        return orders.filter((o) => o.status === status);
      }
      return orders;
    }

    if (method === "POST" && (path === "/orders" || path === "/orders/counter-sale")) {
      // Create new order
      const rawItems = body?.items || body?.orderItems || [];
      const products = getStore(STORAGE_KEYS.PRODUCTS, []);
      const categories = getStore(STORAGE_KEYS.CATEGORIES, []);
      const catMap = new Map(categories.map((c) => [Number(c.id), c]));

      const items = rawItems.map((item, index) => {
        const product = products.find((p) => Number(p.id) === Number(item.productId));
        const category = product?.category || catMap.get(Number(product?.categoryId)) || { id: product?.categoryId || 1, name: "General", categoryType: "DRINK" };
        const quantity = Number(item.quantity || 1);
        const unitPrice = Number(item.price ?? product?.price ?? 0);
        return {
          id: item.id ?? `${Date.now()}-${index}`,
          productId: Number(item.productId),
          productName: item.productName || item.name || product?.name || "Item",
          quantity,
          unitPrice,
          subtotal: unitPrice * quantity,
          size: item.size || null,
          options: item.options || null,
          category,
        };
      });

      const totalAmount = items.reduce((sum, item) => sum + (Number(item.subtotal || 0)), 0);
      const newOrder = {
        id: Date.now(),
        orderNumber: Math.floor(1000 + Math.random() * 9000),
        status: path.includes("counter-sale") ? "PAID" : "PENDING_PAYMENT",
        customerName: body?.customerName || "Walk-in Guest",
        orderType: body?.orderType || "DINE_IN",
        items,
        totalAmount,
        createdAt: new Date().toISOString(),
      };
      orders.unshift(newOrder);
      setStore(STORAGE_KEYS.ORDERS, orders);
      emitServerEvent("/api/stream/staff", "orders-updated", { type: "created", orderId: newOrder.id });
      emitServerEvent("/api/stream/customer", "orders-updated", newOrder);
      return newOrder;
    }
  }

  if (path.match(/^\/orders\/\d+(\/.*)?$/)) {
    const parts = path.split("/");
    const id = Number(parts[2]);
    const action = parts[3];
    const orders = getStore(STORAGE_KEYS.ORDERS, []);
    const idx = orders.findIndex((o) => o.id === id);

    if (method === "GET") {
      return orders[idx] || null;
    }

    if (idx !== -1) {
      if (action === "pay-cash") {
        orders[idx].status = "PAID";
        orders[idx].amountPaid = body?.amountPaid;
      } else if (action === "pay-online") {
        orders[idx].status = "PAID";
      } else if (action === "notify") {
        orders[idx].status = "READY";
      } else if (action === "complete") {
        orders[idx].status = "COMPLETED";
      } else if (action === "void") {
        orders[idx].status = "VOIDED";
      }
      setStore(STORAGE_KEYS.ORDERS, orders);
      emitServerEvent("/api/stream/staff", "orders-updated", { type: "updated", orderId: id, action: action || "update" });
      emitServerEvent("/api/stream/customer", "orders-updated", orders[idx]);
      return orders[idx];
    }
  }

  // --- VOID TICKETS ---
  if (path.startsWith("/void-tickets")) {
    const tickets = getStore(STORAGE_KEYS.VOID_TICKETS, []);
    if (method === "GET") return tickets;
    if (method === "POST" && path.includes("/orders/")) {
      const orderId = Number(path.split("/")[3]);
      const newTicket = { id: Date.now(), orderId, reason: body?.reason || "Customer request", status: "PENDING" };
      tickets.push(newTicket);
      setStore(STORAGE_KEYS.VOID_TICKETS, tickets);
      return newTicket;
    }
    if (path.includes("/approve")) {
      const tId = Number(path.split("/")[2]);
      const t = tickets.find((x) => x.id === tId);
      if (t) t.status = "APPROVED";
      setStore(STORAGE_KEYS.VOID_TICKETS, tickets);
      return t;
    }
    if (path.includes("/reject")) {
      const tId = Number(path.split("/")[2]);
      const t = tickets.find((x) => x.id === tId);
      if (t) t.status = "REJECTED";
      setStore(STORAGE_KEYS.VOID_TICKETS, tickets);
      return t;
    }
  }

  // --- SHIFTS & ATTENDANCE ---
  if (path.startsWith("/shifts")) {
    const shifts = getStore(STORAGE_KEYS.SHIFTS, []);
    const urlObj = new URL("http://localhost" + path);
    const date = urlObj.searchParams.get("date");
    const startDate = urlObj.searchParams.get("startDate");
    const endDate = urlObj.searchParams.get("endDate");

    if (path.includes("/active")) {
      const attendance = getStore(STORAGE_KEYS.ATTENDANCE, []);
      const todayIso = new Date().toISOString().slice(0, 10);
      const todayActive = attendance.filter(
        (r) => (r.attendanceDate === todayIso || (r.timestamp && r.timestamp.slice(0, 10) === todayIso)) && !r.timeOut
      );
      return {
        staff1: todayActive[0]?.staffName || "",
        staff2: todayActive[1]?.staffName || "",
      };
    }

    if (method === "GET") {
      if (path.includes("/all")) {
        return shifts;
      }
      if (startDate && endDate) {
        return shifts.filter((s) => s.shiftDate >= startDate && s.shiftDate <= endDate);
      }
      if (date) {
        return shifts.filter((s) => s.shiftDate === date);
      }
      return shifts;
    }

    if (method === "POST" && path === "/shifts") {
      const newShift = {
        id: Date.now(),
        shiftDate: body?.shiftDate || "",
        staffName: body?.staffName || "",
        startTime: body?.startTime || "",
        endTime: body?.endTime || "",
        color: body?.color || null,
      };
      shifts.push(newShift);
      setStore(STORAGE_KEYS.SHIFTS, shifts);
      return newShift;
    }

    if (path.match(/^\/shifts\/\d+$/)) {
      const id = Number(path.split("/")[2]);
      const idx = shifts.findIndex((s) => Number(s.id) === id);
      if (method === "PUT") {
        if (idx === -1) {
          const err = new Error("Shift not found.");
          err.status = 404;
          throw err;
        }
        shifts[idx] = { ...shifts[idx], ...body, id };
        setStore(STORAGE_KEYS.SHIFTS, shifts);
        return shifts[idx];
      }
      if (method === "DELETE") {
        const filtered = shifts.filter((s) => Number(s.id) !== id);
        setStore(STORAGE_KEYS.SHIFTS, filtered);
        return null;
      }
    }
  }

  if (path.startsWith("/duty-overrides")) {
    return getStore("pos_local_duty_overrides", {});
  }

  if (path.startsWith("/attendance/history")) {
    const records = getStore(STORAGE_KEYS.ATTENDANCE, []);
    const urlObj = new URL("http://localhost" + path);
    const startDate = urlObj.searchParams.get("startDate");
    const endDate = urlObj.searchParams.get("endDate");
    if (startDate && endDate) {
      return records.filter((r) => {
        const d = r.attendanceDate || (r.timestamp && r.timestamp.slice(0, 10));
        return d >= startDate && d <= endDate;
      });
    }
    return records;
  }

  if (path === "/attendance/clock-in" && method === "POST") {
    const staffList = getStore(STORAGE_KEYS.STAFF, []);
    const staffName = (body?.staffName || "").trim();
    const pin = String(body?.pin || "");

    const found = staffList.find(
      (s) => s.name.toLowerCase() === staffName.toLowerCase() && String(s.pin) === pin
    );
    if (!found) {
      const err = new Error("Invalid staff name or PIN.");
      err.status = 401;
      throw err;
    }

    const records = getStore(STORAGE_KEYS.ATTENDANCE, []);
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const nowTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

    const activeIdx = records.findIndex(
      (r) => String(r.staffName || "").toLowerCase() === staffName.toLowerCase() && (r.attendanceDate === todayIso || (r.timestamp && r.timestamp.slice(0, 10) === todayIso)) && !r.timeOut
    );

    if (activeIdx !== -1) {
      return records[activeIdx];
    }

    const newRec = {
      id: Date.now(),
      staffName: found.name,
      attendanceDate: todayIso,
      timeIn: nowTime,
      timeOut: null,
      timestamp: now.toISOString(),
    };
    records.unshift(newRec);
    setStore(STORAGE_KEYS.ATTENDANCE, records);
    return newRec;
  }

  if (path === "/attendance/clock-out" && method === "POST") {
    const staffList = getStore(STORAGE_KEYS.STAFF, []);
    const staffName = (body?.staffName || "").trim();
    const pin = String(body?.pin || "");

    const found = staffList.find(
      (s) => s.name.toLowerCase() === staffName.toLowerCase() && String(s.pin) === pin
    );
    if (!found) {
      const err = new Error("Invalid staff name or PIN.");
      err.status = 401;
      throw err;
    }

    const records = getStore(STORAGE_KEYS.ATTENDANCE, []);
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const nowTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

    const activeIdx = records.findIndex(
      (r) => String(r.staffName || "").toLowerCase() === staffName.toLowerCase() && (r.attendanceDate === todayIso || (r.timestamp && r.timestamp.slice(0, 10) === todayIso)) && !r.timeOut
    );

    if (activeIdx === -1) {
      const err = new Error(`${found.name} is not currently clocked in.`);
      err.status = 400;
      throw err;
    }

    records[activeIdx].timeOut = nowTime;
    setStore(STORAGE_KEYS.ATTENDANCE, records);
    return records[activeIdx];
  }

  if (path.startsWith("/attendance")) {
    const records = getStore(STORAGE_KEYS.ATTENDANCE, []);
    if (method === "GET") {
      const urlObj = new URL("http://localhost" + path);
      const date = urlObj.searchParams.get("date");
      const now = new Date();
      const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      const targetDate = date || todayIso;
      return records.filter((r) => {
        const d = r.attendanceDate || (r.timestamp && r.timestamp.slice(0, 10));
        return d === targetDate;
      });
    }
    if (method === "POST") {
      const newRec = { id: Date.now(), ...body, timestamp: new Date().toISOString() };
      records.unshift(newRec);
      setStore(STORAGE_KEYS.ATTENDANCE, records);
      return newRec;
    }
  }

  // --- MENU SCHEDULE & SESSION ---
  if (path.startsWith("/menu/session")) {
    const schedule = getStore("pos_local_menu_schedule", {
      openTime: "00:00",
      closeTime: "23:59",
      openDays: ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"],
      open: true,
    });
    return {
      sessionId: "local-menu-session-1",
      valid: true,
      menuOpen: schedule.open !== false,
      openTime: schedule.openTime || "00:00",
      closeTime: schedule.closeTime || "23:59",
      openDays: schedule.openDays || ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"],
    };
  }

  if (path.startsWith("/menu/schedule")) {
    if (method === "PUT") {
      setStore("pos_local_menu_schedule", body);
      return body;
    }
    return getStore("pos_local_menu_schedule", {
      openTime: "00:00",
      closeTime: "23:59",
      openDays: ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"],
      open: true,
    });
  }

  // Default fallback for any other unhandled endpoint
  return null;
}

export const posApi = {
  getCategories: () => request("/categories"),
  createCategory: (payload) => request("/categories", { method: "POST", body: JSON.stringify(payload) }),
  updateCategory: (id, payload) => request(`/categories/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteCategory: (id) => request(`/categories/${id}`, { method: "DELETE" }),
  reorderCategories: (categoryIds) => request("/categories/order", { method: "PUT", body: JSON.stringify(categoryIds) }),

  getProducts: (search = "", categoryId = "") => {
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (categoryId) params.set("categoryId", categoryId);
    return request(`/products?${params.toString()}`);
  },
  createProduct: (payload) => request("/products", { method: "POST", body: JSON.stringify(payload) }),
  updateProduct: (id, payload) => request(`/products/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteProduct: (id) => request(`/products/${id}`, { method: "DELETE" }),

  getOrders: (status = "") => request(`/orders${status ? `?status=${encodeURIComponent(status)}` : ""}`),
  getOrdersPage: (page = 0, size = 10) => request(`/orders?page=${page}&size=${size}`),
  getOrderDashboard: (date = "") => request(`/orders/dashboard${date ? `?date=${encodeURIComponent(date)}` : ""}`),
  getOrderById: (id) => request(`/orders/${id}`),
  createCounterSale: (payload) => request("/orders/counter-sale", { method: "POST", body: JSON.stringify(payload) }),
  createOrder: (payload) => request("/orders", { method: "POST", body: JSON.stringify(payload) }),
  payCash: (id, amountPaid) => request(`/orders/${id}/pay-cash`, { method: "POST", body: JSON.stringify({ amountPaid }) }),
  payOnline: (id) => request(`/orders/${id}/pay-online`, { method: "POST" }),
  notifyOrder: (id) => request(`/orders/${id}/notify`, { method: "POST" }),
  completeOrder: (id) => request(`/orders/${id}/complete`, { method: "POST" }),
  voidOrder: (id) => request(`/orders/${id}/void`, { method: "POST" }),

  getVoidTickets: (status = "") => request(`/void-tickets${status ? `?status=${encodeURIComponent(status)}` : ""}`),
  requestVoid: (orderId, reason) => request(`/void-tickets/orders/${orderId}`, { method: "POST", body: JSON.stringify({ reason }) }),
  approveVoidTicket: (id) => request(`/void-tickets/${id}/approve`, { method: "POST" }),
  rejectVoidTicket: (id) => request(`/void-tickets/${id}/reject`, { method: "POST" }),
  cancelVoidTicket: (id) => request(`/void-tickets/${id}/cancel`, { method: "POST" }),
  cleanupUnpaidOrders: () => request("/orders/cleanup-unpaid", { method: "POST" }),
  getSalesSummary: (date = "") => request(`/orders/summary${date ? `?date=${encodeURIComponent(date)}` : ""}`),
  getSalesSummaryRange: (startDate, endDate) => request(`/orders/summary?startDate=${startDate}&endDate=${endDate}`),

  getActiveShifts: () => request("/shifts/active"),
  getAllShifts: () => request("/shifts/all"),
  getShifts: (date = "") => request(`/shifts${date ? `?date=${encodeURIComponent(date)}` : ""}`),
  getWeekShifts: (startDate, endDate) => request(`/shifts?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`),
  createShift: (payload) => request("/shifts", { method: "POST", body: JSON.stringify(payload) }),
  updateShift: (id, payload) => request(`/shifts/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteShift: (id) => request(`/shifts/${id}`, { method: "DELETE" }),
  getDutyOverrides: () => request("/duty-overrides"),
  getAttendance: (date = "") => request(`/attendance${date ? `?date=${encodeURIComponent(date)}` : ""}`),
  getAttendanceHistory: (startDate, endDate) => request(`/attendance/history?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`),
  clockIn: (payload) => request("/attendance/clock-in", { method: "POST", body: JSON.stringify(payload) }),
  clockOut: (payload) => request("/attendance/clock-out", { method: "POST", body: JSON.stringify(payload) }),

  getMenuSchedule: () => request("/menu/schedule"),
  updateMenuSchedule: (payload) => request("/menu/schedule", { method: "PUT", body: JSON.stringify(payload) }),
  openMenuSession: () => request("/menu/session"),

  getStaffUsers: () => request("/staff-users"),
  createStaffUser: (payload) => request("/staff-users", { method: "POST", body: JSON.stringify(payload) }),
  updateStaffUser: (id, payload) => request(`/staff-users/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteStaffUser: (id) => request(`/staff-users/${id}`, { method: "DELETE" }),
  toggleStaffUserActive: (id) => request(`/staff-users/${id}/active`, { method: "POST" }),
  loginStaffUser: (payload) => request("/staff-users/login", { method: "POST", body: JSON.stringify(payload) }),
  validateStaffSession: () => request("/staff-users/staff-session"),
  getStaffPreferences: () => request("/staff-users/preferences"),
  updateStaffPreferences: (payload) => request("/staff-users/preferences", { method: "PUT", body: JSON.stringify(payload) }),
  staffLogout: () => request("/staff-users/staff-logout", { method: "POST" }),
  changePin: (oldPin, newPin) => request("/staff-users/change-pin", { method: "POST", body: JSON.stringify({ oldPin, newPin }) }),
};
