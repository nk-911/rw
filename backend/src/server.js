require("dotenv").config();
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Pool } = require("pg");

const app = express();
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : false
});
const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

const frontendOrigins = (process.env.FRONTEND_URL || "")
  .split(",")
  .map(origin => origin.trim())
  .filter(Boolean);
const corsOrigin = frontendOrigins.length
  ? frontendOrigins
  : process.env.NODE_ENV === "production"
    ? false
    : true;

app.use(cors({ origin: corsOrigin }));
app.use(express.json());

const auth = async (req, res, next) => {
  try {
    const header = req.headers.authorization || "";
    if (!header.startsWith("Bearer ")) return res.status(401).json({ error: "Login required" });
    req.user = jwt.verify(header.slice(7), JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired session" });
  }
};

const admin = (req, res, next) => {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Admin access required" });
  next();
};

async function init() {
  if (!JWT_SECRET || JWT_SECRET.length < 32 || JWT_SECRET === "replace-with-a-unique-64-character-secret") {
    throw new Error("Set JWT_SECRET to a unique secret with at least 32 characters");
  }
  if (!ADMIN_EMAIL || !ADMIN_EMAIL.includes("@")) {
    throw new Error("Set ADMIN_EMAIL to the email address for the admin account");
  }
  if (!ADMIN_PASSWORD || ADMIN_PASSWORD.length < 16 || ADMIN_PASSWORD === "replace-with-a-unique-strong-password") {
    throw new Error("Set ADMIN_PASSWORD to a unique password with at least 16 characters");
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY, name VARCHAR(100) NOT NULL, email VARCHAR(150) UNIQUE NOT NULL,
      password_hash TEXT NOT NULL, role VARCHAR(20) NOT NULL DEFAULT 'commuter',
      home_area VARCHAR(100), work_area VARCHAR(100), created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS routes (
      id SERIAL PRIMARY KEY, origin VARCHAR(100) NOT NULL, destination VARCHAR(100) NOT NULL,
      transit_mode VARCHAR(30) NOT NULL, fare NUMERIC(10,2) NOT NULL, travel_time INTEGER NOT NULL,
      peak_note TEXT, status VARCHAR(20) DEFAULT 'pending', is_flagged BOOLEAN NOT NULL DEFAULT FALSE,
      created_by INTEGER REFERENCES users(id),
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    ALTER TABLE routes ADD COLUMN IF NOT EXISTS is_flagged BOOLEAN NOT NULL DEFAULT FALSE;
    CREATE TABLE IF NOT EXISTS saved_routes (
      id SERIAL PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      route_id INTEGER REFERENCES routes(id) ON DELETE CASCADE, UNIQUE(user_id, route_id)
    );
    CREATE TABLE IF NOT EXISTS delay_reports (
      id SERIAL PRIMARY KEY, route_id INTEGER REFERENCES routes(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id), status VARCHAR(40) NOT NULL, note TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS guides (
      id SERIAL PRIMARY KEY, title VARCHAR(150) NOT NULL, category VARCHAR(50) NOT NULL,
      content TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS bookmarks (
      id SERIAL PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      guide_id INTEGER REFERENCES guides(id) ON DELETE CASCADE, UNIQUE(user_id, guide_id)
    );
  `);

  const adminPassword = await bcrypt.hash(ADMIN_PASSWORD, 10);
  await pool.query(
    `INSERT INTO users(name,email,password_hash,role,home_area,work_area)
     VALUES ('RouteWise Admin',$1,$2,'admin','Accra','Accra')
     ON CONFLICT (email) DO UPDATE SET password_hash=EXCLUDED.password_hash, role='admin'`,
    [ADMIN_EMAIL.toLowerCase(), adminPassword]
  );
  await pool.query(
    `INSERT INTO routes(origin,destination,transit_mode,fare,travel_time,peak_note,status)
     SELECT seed.origin, seed.destination, seed.transit_mode, seed.fare, seed.travel_time, seed.peak_note, 'approved'
     FROM (VALUES
       ('Circle','Legon','Tro-tro',5.50,48,'Heavy queues before 8:00 AM'),
       ('Kaneshie','Osu','Shared Taxi',18.00,35,'Delays around Korle Bu'),
       ('Madina','Tema','Bus',12.00,75,'Accra-Tema motorway congestion')
     ) AS seed(origin,destination,transit_mode,fare,travel_time,peak_note)
     WHERE NOT EXISTS (
       SELECT 1 FROM routes existing
       WHERE existing.origin=seed.origin AND existing.destination=seed.destination
         AND existing.transit_mode=seed.transit_mode
     )`
  );
  await pool.query(
    `INSERT INTO guides(title,category,content)
     SELECT seed.title, seed.category, seed.content
     FROM (VALUES
       ('Board safely','Safety','Wait in a well-lit area, allow passengers to alight, and keep your exit clear.'),
       ('Protect belongings','Safety','Keep bags closed and within sight. Avoid displaying valuables near open windows.'),
       ('Know your fare','Etiquette','Confirm the fare before boarding and keep small change ready when possible.')
     ) AS seed(title,category,content)
     WHERE NOT EXISTS (SELECT 1 FROM guides existing WHERE existing.title=seed.title)`
  );
}

app.get("/api/health", (_, res) => res.json({ status: "ok" }));

app.post("/api/auth/register", async (req, res) => {
  try {
    const { name, email, password, homeArea = "", workArea = "" } = req.body;
    if (!name || !email || !password) return res.status(400).json({ error: "Name, email and password are required" });
    const hash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      `INSERT INTO users(name,email,password_hash,role,home_area,work_area)
       VALUES($1,$2,$3,'commuter',$4,$5) RETURNING id,name,email,role,home_area,work_area`,
      [name, email.toLowerCase(), hash, homeArea, workArea]
    );
    const user = result.rows[0];
    res.status(201).json({ user, token: jwt.sign({ id: user.id, role: user.role, name: user.name }, JWT_SECRET) });
  } catch (error) {
    res.status(400).json({ error: error.code === "23505" ? "Email already registered" : "Unable to register" });
  }
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body;
  const result = await pool.query("SELECT * FROM users WHERE email=$1", [email.toLowerCase()]);
  const user = result.rows[0];
  if (!user || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ error: "Invalid credentials" });
  const safe = { id: user.id, name: user.name, email: user.email, role: user.role, homeArea: user.home_area, workArea: user.work_area };
  res.json({ user: safe, token: jwt.sign({ id: user.id, role: user.role, name: user.name }, JWT_SECRET) });
});

app.get("/api/profile", auth, async (req, res) => {
  const result = await pool.query("SELECT id,name,email,role,home_area,work_area FROM users WHERE id=$1", [req.user.id]);
  res.json({ user: result.rows[0] });
});

app.put("/api/profile", auth, async (req, res) => {
  const { name, homeArea, workArea } = req.body;
  const result = await pool.query(
    "UPDATE users SET name=$1,home_area=$2,work_area=$3 WHERE id=$4 RETURNING id,name,email,role,home_area,work_area",
    [name, homeArea, workArea, req.user.id]
  );
  res.json({ user: result.rows[0] });
});

app.get("/api/routes", async (req, res) => {
  const { origin, destination, mode, minFare, maxFare } = req.query;
  for (const [label, value] of [["Minimum fare", minFare], ["Maximum fare", maxFare]]) {
    if (value !== undefined && value !== "" && (!Number.isFinite(Number(value)) || Number(value) < 0)) {
      return res.status(400).json({ error: `${label} must be a non-negative number` });
    }
  }
  if (minFare !== undefined && maxFare !== undefined && Number(minFare) > Number(maxFare)) {
    return res.status(400).json({ error: "Minimum fare cannot exceed maximum fare" });
  }
  const values = [];
  const clauses = ["status='approved'", "is_flagged=FALSE"];
  const add = (sql, value) => { values.push(value); clauses.push(sql.replace("?", `$${values.length}`)); };
  if (origin) add("origin ILIKE ?", `%${origin}%`);
  if (destination) add("destination ILIKE ?", `%${destination}%`);
  if (mode) add("transit_mode=?", mode);
  if (minFare !== undefined && minFare !== "") add("fare>=?", Number(minFare));
  if (maxFare !== undefined && maxFare !== "") add("fare<=?", Number(maxFare));
  const result = await pool.query(`SELECT * FROM routes WHERE ${clauses.join(" AND ")} ORDER BY created_at DESC`, values);
  res.json({ routes: result.rows });
});

app.post("/api/routes", auth, async (req, res) => {
  const { origin, destination, mode, fare, travelTime, peakNote } = req.body;
  if (!origin || !destination || !mode || !fare) return res.status(400).json({ error: "Required route fields missing" });
  const result = await pool.query(
    `INSERT INTO routes(origin,destination,transit_mode,fare,travel_time,peak_note,status,created_by)
     VALUES($1,$2,$3,$4,$5,$6,'pending',$7) RETURNING *`,
    [origin, destination, mode, fare, travelTime || 0, peakNote || "", req.user.id]
  );
  res.status(201).json({ route: result.rows[0] });
});

app.post("/api/routes/:id/save", auth, async (req, res) => {
  await pool.query("INSERT INTO saved_routes(user_id,route_id) VALUES($1,$2) ON CONFLICT DO NOTHING", [req.user.id, req.params.id]);
  res.json({ saved: true });
});

app.get("/api/saved", auth, async (req, res) => {
  const result = await pool.query(`SELECT r.* FROM routes r JOIN saved_routes s ON s.route_id=r.id WHERE s.user_id=$1`, [req.user.id]);
  res.json({ routes: result.rows });
});

app.post("/api/routes/:id/delay", auth, async (req, res) => {
  const { status, note } = req.body;
  if (!status) return res.status(400).json({ error: "Status is required" });
  await pool.query("INSERT INTO delay_reports(route_id,user_id,status,note) VALUES($1,$2,$3,$4)", [req.params.id, req.user.id, status, note || ""]);
  res.status(201).json({ reported: true });
});

app.get("/api/routes/:id/delay", async (req, res) => {
  const result = await pool.query("SELECT * FROM delay_reports WHERE route_id=$1 ORDER BY created_at DESC LIMIT 20", [req.params.id]);
  res.json({ reports: result.rows });
});

app.get("/api/guides", async (req, res) => {
  const { search, category } = req.query;
  const values = [];
  const clauses = [];
  if (search) { values.push(`%${search}%`); clauses.push(`(title ILIKE $${values.length} OR content ILIKE $${values.length})`); }
  if (category) { values.push(category); clauses.push(`category=$${values.length}`); }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const result = await pool.query(`SELECT * FROM guides ${where} ORDER BY id`, values);
  res.json({ guides: result.rows });
});

app.post("/api/guides/:id/bookmark", auth, async (req, res) => {
  await pool.query("INSERT INTO bookmarks(user_id,guide_id) VALUES($1,$2) ON CONFLICT DO NOTHING", [req.user.id, req.params.id]);
  res.json({ bookmarked: true });
});

app.get("/api/admin/analytics", auth, admin, async (req, res) => {
  const [routeCount, reports, commuters, routes, guides] = await Promise.all([
    pool.query("SELECT COUNT(*) count FROM routes"),
    pool.query("SELECT COUNT(*) count FROM delay_reports"),
    pool.query("SELECT COUNT(*) count FROM users WHERE role='commuter'"),
    pool.query("SELECT * FROM routes ORDER BY CASE WHEN status='pending' THEN 0 ELSE 1 END, created_at DESC"),
    pool.query("SELECT * FROM guides ORDER BY id")
  ]);
  res.json({
    metrics: { routes: Number(routeCount.rows[0].count), delayUpdates: Number(reports.rows[0].count), activeCommuters: Number(commuters.rows[0].count) },
    routes: routes.rows,
    pending: routes.rows.filter(route => route.status === "pending"),
    guides: guides.rows
  });
});

app.patch("/api/admin/routes/:id", auth, admin, async (req, res) => {
  const { status, origin, destination, fare, travelTime, peakNote, transitMode, isFlagged } = req.body;
  if (status !== undefined && !["pending", "approved"].includes(status)) {
    return res.status(400).json({ error: "Route status must be pending or approved" });
  }
  if ([origin, destination].some(value => value !== undefined && (typeof value !== "string" || !value.trim()))) {
    return res.status(400).json({ error: "Origin and destination cannot be empty" });
  }
  if (transitMode !== undefined && !["Tro-tro", "Shared Taxi", "Bus"].includes(transitMode)) {
    return res.status(400).json({ error: "Choose a supported transit mode" });
  }
  if (fare !== undefined && (!Number.isFinite(Number(fare)) || Number(fare) < 0)) {
    return res.status(400).json({ error: "Fare must be a non-negative number" });
  }
  if (travelTime !== undefined && (!Number.isInteger(Number(travelTime)) || Number(travelTime) < 1)) {
    return res.status(400).json({ error: "Travel time must be a positive whole number" });
  }
  if (isFlagged !== undefined && typeof isFlagged !== "boolean") {
    return res.status(400).json({ error: "Flag status must be true or false" });
  }
  const result = await pool.query(
    `UPDATE routes SET status=COALESCE($1,status),origin=COALESCE($2,origin),destination=COALESCE($3,destination),
     fare=COALESCE($4,fare),travel_time=COALESCE($5,travel_time),peak_note=COALESCE($6,peak_note),
     transit_mode=COALESCE($7,transit_mode),is_flagged=COALESCE($8,is_flagged)
     WHERE id=$9 RETURNING *`,
    [status, origin?.trim(), destination?.trim(), fare, travelTime, peakNote, transitMode, isFlagged, req.params.id]
  );
  if (!result.rowCount) return res.status(404).json({ error: "Route not found" });
  res.json({ route: result.rows[0] });
});

app.delete("/api/admin/routes/:id", auth, admin, async (req, res) => {
  const result = await pool.query("DELETE FROM routes WHERE id=$1", [req.params.id]);
  if (!result.rowCount) return res.status(404).json({ error: "Route not found" });
  res.status(204).send();
});

app.post("/api/admin/guides", auth, admin, async (req, res) => {
  const { title, category, content } = req.body;
  if (![title, category, content].every(value => typeof value === "string" && value.trim()) || title.trim().length > 150 || category.trim().length > 50) {
    return res.status(400).json({ error: "Title, category, and guide text are required" });
  }
  const result = await pool.query(
    "INSERT INTO guides(title,category,content) VALUES($1,$2,$3) RETURNING *",
    [title.trim(), category.trim(), content.trim()]
  );
  res.status(201).json({ guide: result.rows[0] });
});

app.put("/api/admin/guides/:id", auth, admin, async (req, res) => {
  const { title, category, content } = req.body;
  if (![title, category, content].every(value => typeof value === "string" && value.trim()) || title.trim().length > 150 || category.trim().length > 50) {
    return res.status(400).json({ error: "Title, category, and guide text are required" });
  }
  const result = await pool.query(
    "UPDATE guides SET title=$1,category=$2,content=$3 WHERE id=$4 RETURNING *",
    [title.trim(), category.trim(), content.trim(), req.params.id]
  );
  if (!result.rowCount) return res.status(404).json({ error: "Guide not found" });
  res.json({ guide: result.rows[0] });
});

app.delete("/api/admin/guides/:id", auth, admin, async (req, res) => {
  const result = await pool.query("DELETE FROM guides WHERE id=$1", [req.params.id]);
  if (!result.rowCount) return res.status(404).json({ error: "Guide not found" });
  res.status(204).send();
});

const port = process.env.PORT || 3000;
init().then(() => app.listen(port, () => console.log(`RouteWise API running on port ${port}`))).catch(error => {
  console.error("Database initialization failed:", error.message);
  process.exit(1);
});
