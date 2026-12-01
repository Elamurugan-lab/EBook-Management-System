require("dotenv").config();
const express = require("express");
const mysql = require("mysql2/promise");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const app = express();
const PORT = process.env.PORT || 5000;
const IS_PROD = process.env.NODE_ENV === "production";
const JWT_SECRET = process.env.JWT_SECRET || (IS_PROD ? null : "ebook_dev_secret_key_change_me");

if (!JWT_SECRET) {
  console.error("FATAL: JWT_SECRET environment variable is required in production.");
  process.exit(1);
}
if (!process.env.JWT_SECRET) {
  console.warn("WARNING: JWT_SECRET is not set in .env; using development fallback secret.");
}

// Middleware
const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(",").map(o => o.trim()).filter(Boolean)
  : null;

app.use(cors(allowedOrigins ? {
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("CORS policy: Origin not allowed"));
  }
} : {}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Block direct public static access to paid PDF files (must go through /api/downloads/:bookId)
app.use("/pdf", (req, res) => {
  return res.status(403).json({
    success: false,
    message: "Direct access to PDF files is forbidden. Please purchase and use the authenticated download endpoint."
  });
});

// Serve static frontend files
app.use(express.static(path.join(__dirname, "client")));

// MySQL Connection Pool
const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "ebook",
  ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: false } : undefined,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

// Auto-initialize Database Tables on Startup
async function initDatabase() {
  try {
    const connection = await pool.getConnection();

    await connection.query(`
      CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL UNIQUE,
        password VARCHAR(255) NOT NULL,
        role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS categories (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(100) NOT NULL UNIQUE,
        slug VARCHAR(100) NOT NULL UNIQUE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS books (
        id INT AUTO_INCREMENT PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        author VARCHAR(255) NOT NULL,
        category VARCHAR(100) NOT NULL DEFAULT 'General',
        category_id INT DEFAULT NULL,
        price DECIMAL(10,2) NOT NULL DEFAULT 0.00,
        image TEXT,
        pdf_url TEXT,
        description TEXT,
        published_date DATE DEFAULT NULL,
        status ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS purchases (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT DEFAULT NULL,
        email VARCHAR(255) NOT NULL,
        book_id INT NOT NULL,
        book_title VARCHAR(255) NOT NULL DEFAULT '',
        price DECIMAL(10,2) NOT NULL DEFAULT 0.00,
        payment_status VARCHAR(50) DEFAULT 'completed',
        order_status VARCHAR(50) DEFAULT 'completed',
        purchase_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Auto-migrate missing columns for pre-existing MySQL tables
    const alterBookColumns = [
      "ALTER TABLE books ADD COLUMN category VARCHAR(100) NOT NULL DEFAULT 'General'",
      "ALTER TABLE books ADD COLUMN category_id INT DEFAULT NULL",
      "ALTER TABLE books ADD COLUMN price DECIMAL(10,2) NOT NULL DEFAULT 0.00",
      "ALTER TABLE books ADD COLUMN image TEXT",
      "ALTER TABLE books ADD COLUMN pdf_url TEXT",
      "ALTER TABLE books ADD COLUMN description TEXT",
      "ALTER TABLE books ADD COLUMN published_date DATE DEFAULT NULL",
      "ALTER TABLE books ADD COLUMN status VARCHAR(50) NOT NULL DEFAULT 'active'"
    ];
    for (const alterSql of alterBookColumns) {
      try {
        await connection.query(alterSql);
      } catch (e) {
        if (e.errno !== 1060) console.warn("Book migration note:", e.message);
      }
    }

    const alterPurchaseColumns = [
      "ALTER TABLE purchases ADD COLUMN user_id INT DEFAULT NULL",
      "ALTER TABLE purchases ADD COLUMN book_title VARCHAR(255) DEFAULT ''",
      "ALTER TABLE purchases ADD COLUMN price DECIMAL(10,2) NOT NULL DEFAULT 0.00",
      "ALTER TABLE purchases ADD COLUMN payment_status VARCHAR(50) DEFAULT 'completed'",
      "ALTER TABLE purchases ADD COLUMN order_status VARCHAR(50) DEFAULT 'completed'",
      "ALTER TABLE purchases ADD COLUMN purchase_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP"
    ];
    for (const alterSql of alterPurchaseColumns) {
      try {
        await connection.query(alterSql);
      } catch (e) {
        if (e.errno !== 1060) console.warn("Purchase migration note:", e.message);
      }
    }

    // Seed default categories if empty
    const [cats] = await connection.query("SELECT COUNT(*) as count FROM categories");
    if (cats[0].count === 0) {
      const defaultCategories = [
        ['Programming', 'programming'],
        ['Technology', 'technology'],
        ['Science', 'science'],
        ['Business', 'business'],
        ['Fiction', 'fiction'],
        ['Education', 'education'],
        ['Self Development', 'self-development'],
        ['Computer Science', 'computer-science'],
        ['Other', 'other']
      ];
      for (const cat of defaultCategories) {
        await connection.query("INSERT INTO categories (name, slug) VALUES (?, ?)", cat);
      }
    }

    // Seed default admin if empty
    const [admins] = await connection.query("SELECT * FROM users WHERE role='admin'");
    if (admins.length === 0) {
      const adminPass = await bcrypt.hash("admin123", 10);
      await connection.query(
        "INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)",
        ["Administrator", "admin@ebook.com", adminPass, "admin"]
      );
      console.log("Default admin created: admin@ebook.com / admin123");
    }

    // Seed sample books if empty
    const [bks] = await connection.query("SELECT COUNT(*) as count FROM books");
    if (bks[0].count === 0) {
      const sampleBooks = [
        ['Mastering Python 3', 'Guido Van Rossum', 'Programming', 29.99, 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=500', 'sample-python.pdf', 'Complete guide to advanced Python data structures, async programming, and object oriented architecture.', '2025-01-15'],
        ['Clean Code Architecture', 'Robert C. Martin', 'Computer Science', 34.50, 'https://images.unsplash.com/photo-1532012197267-da84d127e765?w=500', 'sample-cleancode.pdf', 'Learn software craftsmanship, code refactoring, testing strategies, and modular application design.', '2024-11-20'],
        ['Fullstack Web Development with Node & React', 'Sarah Jenkins', 'Technology', 39.99, 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=500', 'sample-fullstack.pdf', 'Master front-end components, REST APIs, GraphQL, database modeling, and cloud deployments.', '2025-02-10'],
        ['Database Systems & SQL Optimization', 'Michael Stonebraker', 'Computer Science', 27.00, 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=500', 'sample-dbms.pdf', 'In-depth database design, relational algebra, indexing, query execution planning, and transactions.', '2024-08-05'],
        ['The Modern Tech Startup Guide', 'Alex Hormozi', 'Business', 19.99, 'https://images.unsplash.com/photo-1507842217343-583bb7270b66?w=500', 'sample-startup.pdf', 'Actionable strategies for scaling technology startups, product market fit, and fundraising.', '2025-03-01']
      ];
      for (const b of sampleBooks) {
        await connection.query(
          "INSERT INTO books (title, author, category, price, image, pdf_url, description, published_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          b
        );
      }
    }

    connection.release();
    console.log("Database initialized successfully ✅");
  } catch (err) {
    console.error("Database initialization warning:", err.message);
  }
}

// Database initialization is awaited during server startup below

// ============================================================
// AUTHENTICATION MIDDLEWARE
// ============================================================
function authenticateToken(req, res, next) {
  const authHeader = req.headers["authorization"];
  const token = (authHeader && authHeader.split(" ")[1]) || req.query.token;

  if (!token) {
    return res.status(401).json({ success: false, message: "Access denied. Authentication token required." });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      const message = err.name === "TokenExpiredError"
        ? "Session expired. Please log in again."
        : "Invalid session token. Please log in again.";
      return res.status(401).json({ success: false, message });
    }
    req.user = user;
    next();
  });
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({ success: false, message: "Forbidden: Admin privileges required." });
  }
  next();
}


// ============================================================
// 1. AUTHENTICATION API ROUTES
// ============================================================

// POST /api/auth/register
app.post("/api/auth/register", async (req, res) => {
  try {
    const { name, email, password, role } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: "All fields (name, email, password) are required." });
    }

    if (password.length < 6) {
      return res.status(400).json({ success: false, message: "Password must be at least 6 characters long." });
    }

    const cleanEmail = email.toLowerCase().trim();

    // Check duplicate user
    const [existing] = await pool.query("SELECT id FROM users WHERE email = ?", [cleanEmail]);
    if (existing.length > 0) {
      return res.status(409).json({ success: false, message: "User with this email already exists." });
    }

    if (role && role !== "user") {
      return res.status(403).json({ success: false, message: "Admin accounts cannot be self-registered." });
    }

    // Hash password and always enforce standard 'user' role on public registration
    const hashedPassword = await bcrypt.hash(password, 10);
    const userRole = "user";

    const [result] = await pool.query(
      "INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)",
      [name.trim(), cleanEmail, hashedPassword, userRole]
    );

    res.status(201).json({
      success: true,
      message: "Registration successful. You can now log in.",
      userId: result.insertId
    });
  } catch (err) {
    console.error("Register Error:", err);
    res.status(500).json({ success: false, message: "Internal server error during registration." });
  }
});

// POST /api/auth/login
app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password, role } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: "Email and password are required." });
    }

    const cleanEmail = email.toLowerCase().trim();
    const [users] = await pool.query("SELECT * FROM users WHERE email = ?", [cleanEmail]);

    if (users.length === 0) {
      return res.status(401).json({ success: false, message: "Invalid email or password." });
    }

    const user = users[0];

    // Password comparison (support bcrypt and legacy plain text fallback)
    let isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch && password === user.password) {
      isMatch = true; // Legacy plain text match
      // Auto upgrade password to hash
      const upgradedHash = await bcrypt.hash(password, 10);
      await pool.query("UPDATE users SET password = ? WHERE id = ?", [upgradedHash, user.id]);
    }

    if (!isMatch) {
      return res.status(401).json({ success: false, message: "Invalid email or password." });
    }

    if (role && user.role !== role) {
      return res.status(403).json({ success: false, message: `Access denied. You are registered as a ${user.role}.` });
    }

    // Generate JWT token
    const token = jwt.sign(
      { id: user.id, name: user.name, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.json({
      success: true,
      status: "success",
      message: "Login successful.",
      token: token,
      role: user.role,
      email: user.email,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role
      }
    });
  } catch (err) {
    console.error("Login Error:", err);
    res.status(500).json({ success: false, message: "Internal server error during login." });
  }
});

// GET /api/auth/me
app.get("/api/auth/me", authenticateToken, async (req, res) => {
  try {
    const [users] = await pool.query("SELECT id, name, email, role, created_at FROM users WHERE id = ?", [req.user.id]);
    if (users.length === 0) {
      return res.status(404).json({ success: false, message: "User not found." });
    }
    res.json({ success: true, user: users[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: "Server error fetching user profile." });
  }
});

// Legacy Endpoint Support for older client code
app.post("/login", (req, res) => res.redirect(307, "/api/auth/login"));
app.post("/register", (req, res) => res.redirect(307, "/api/auth/register"));


// ============================================================
// 2. BOOK API ROUTES
// ============================================================

// Sample Seed Books Array (Fallback catalog data)
const SAMPLE_BOOKS = [
  { id: 1, title: 'Mastering Python 3', author: 'Guido Van Rossum', category: 'Programming', price: 29.99, image: 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=500', pdf_url: 'sample-python.pdf', description: 'Complete guide to advanced Python data structures, async programming, and object oriented architecture.', published_date: '2025-01-15', status: 'active' },
  { id: 2, title: 'Clean Code Architecture', author: 'Robert C. Martin', category: 'Computer Science', price: 34.50, image: 'https://images.unsplash.com/photo-1532012197267-da84d127e765?w=500', pdf_url: 'sample-cleancode.pdf', description: 'Learn software craftsmanship, code refactoring, testing strategies, and modular application design.', published_date: '2024-11-20', status: 'active' },
  { id: 3, title: 'Fullstack Web Development with Node & React', author: 'Sarah Jenkins', category: 'Technology', price: 39.99, image: 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=500', pdf_url: 'sample-fullstack.pdf', description: 'Master front-end components, REST APIs, GraphQL, database modeling, and cloud deployments.', published_date: '2025-02-10', status: 'active' },
  { id: 4, title: 'Database Systems & SQL Optimization', author: 'Michael Stonebraker', category: 'Computer Science', price: 27.00, image: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=500', pdf_url: 'sample-dbms.pdf', description: 'In-depth database design, relational algebra, indexing, query execution planning, and transactions.', published_date: '2024-08-05', status: 'active' },
  { id: 5, title: 'The Modern Tech Startup Guide', author: 'Alex Hormozi', category: 'Business', price: 19.99, image: 'https://images.unsplash.com/photo-1507842217343-583bb7270b66?w=500', pdf_url: 'sample-startup.pdf', description: 'Actionable strategies for scaling technology startups, product market fit, and fundraising.', published_date: '2025-03-01', status: 'active' }
];

// Helper to filter sample books by search & category
function filterSampleBooks(search, category, limit) {
  let result = SAMPLE_BOOKS.filter(b => b.status === "active");
  if (category && category !== "All") {
    result = result.filter(b => b.category.toLowerCase() === category.toLowerCase());
  }
  if (search) {
    const term = search.toLowerCase().trim();
    result = result.filter(b => 
      b.title.toLowerCase().includes(term) || 
      b.author.toLowerCase().includes(term) || 
      b.description.toLowerCase().includes(term)
    );
  }
  if (limit && !isNaN(parseInt(limit))) {
    result = result.slice(0, parseInt(limit));
  }
  return result;
}

// GET /api/books (Support search, category, sort, limit)
const getBooksHandler = async (req, res) => {
  const { search, category, limit, sort } = req.query;

  try {
    let sql = `
      SELECT books.*,
        (SELECT COUNT(*) FROM purchases p WHERE p.book_id = books.id) AS purchase_count
      FROM books
      WHERE (status = 'active' OR status IS NULL OR status = '')
    `;
    const params = [];

    if (category && category !== "All") {
      if (!isNaN(parseInt(category))) {
        sql += " AND (category_id = ? OR LOWER(category) = LOWER(?))";
        params.push(parseInt(category), category);
      } else {
        sql += " AND LOWER(category) = LOWER(?)";
        params.push(category);
      }
    }

    if (search) {
      sql += " AND (LOWER(title) LIKE ? OR LOWER(author) LIKE ? OR LOWER(description) LIKE ? OR LOWER(category) LIKE ?)";
      const term = `%${search.toLowerCase().trim()}%`;
      params.push(term, term, term, term);
    }

    if (sort === "popular") {
      sql += " ORDER BY purchase_count DESC, books.id DESC";
    } else if (sort === "latest") {
      sql += " ORDER BY books.created_at DESC, books.id DESC";
    } else if (sort === "price_asc") {
      sql += " ORDER BY books.price ASC, books.id DESC";
    } else if (sort === "price_desc") {
      sql += " ORDER BY books.price DESC, books.id DESC";
    } else {
      sql += " ORDER BY books.id DESC";
    }

    if (limit && !isNaN(parseInt(limit)) && parseInt(limit) > 0) {
      sql += " LIMIT ?";
      params.push(parseInt(limit));
    }

    const [books] = await pool.query(sql, params);
    return res.json(books || []);

  } catch (err) {
    console.error("Get Books DB Warning (using fallback):", err.message);
    const fallback = filterSampleBooks(search, category, limit);
    return res.json(fallback);
  }
};

app.get("/api/books", getBooksHandler);
app.get("/books", getBooksHandler);

// GET /api/books/:id
app.get("/api/books/:id", async (req, res) => {
  const bookId = req.params.id;

  try {
    const [books] = await pool.query("SELECT * FROM books WHERE id = ?", [bookId]);
    if (books.length > 0) {
      return res.json({ success: true, book: books[0] });
    }
    return res.status(404).json({ success: false, message: "Book not found." });
  } catch (err) {
    console.error("Get Book Details DB Warning:", err.message);
    const sampleBook = SAMPLE_BOOKS.find(b => b.id == bookId);
    if (sampleBook) {
      return res.json({ success: true, book: sampleBook });
    }
    return res.status(500).json({ success: false, message: "Error retrieving book details." });
  }
});

// POST /api/books (Add Book - Admin Only)
const addBookHandler = async (req, res) => {
  try {
    const { title, author, category, price, image, pdf_url, description, published_date } = req.body;

    if (!title || !title.trim() || !author || !author.trim()) {
      return res.status(400).json({ success: false, message: "Title and author are required." });
    }

    const parsedPrice = price === undefined || price === "" ? 0.00 : parseFloat(price);
    if (isNaN(parsedPrice) || parsedPrice < 0) {
      return res.status(400).json({ success: false, message: "Price must be a valid non-negative number." });
    }

    const cleanCategory = (category && String(category).trim()) || "General";
    let categoryId = null;
    try {
      const [catRows] = await pool.query("SELECT id FROM categories WHERE LOWER(name) = LOWER(?) LIMIT 1", [cleanCategory]);
      if (catRows.length > 0) categoryId = catRows[0].id;
    } catch (e) {}

    const cleanPdfUrl = pdf_url && String(pdf_url).trim() ? path.basename(String(pdf_url).trim()) : null;

    const sql = `
      INSERT INTO books (title, author, category, category_id, price, image, pdf_url, description, published_date, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
    `;

    const [result] = await pool.query(sql, [
      title.trim(),
      author.trim(),
      cleanCategory,
      categoryId,
      parsedPrice,
      (image && String(image).trim()) || "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=500",
      cleanPdfUrl,
      (description && String(description).trim()) || "",
      published_date || new Date().toISOString().split("T")[0]
    ]);

    res.status(201).json({
      success: true,
      message: "Book added successfully ✅",
      bookId: result.insertId
    });
  } catch (err) {
    console.error("Add Book Error:", err);
    res.status(500).json({ success: false, message: "Error adding book to database." });
  }
};

app.post("/api/books", authenticateToken, requireAdmin, addBookHandler);
app.post("/addBook", authenticateToken, requireAdmin, addBookHandler);
app.post("/add-book", authenticateToken, requireAdmin, addBookHandler);

// PUT /api/books/:id (Update Book - Admin Only)
const updateBookHandler = async (req, res) => {
  try {
    const id = req.params.id;
    const [existingRows] = await pool.query("SELECT * FROM books WHERE id = ?", [id]);
    if (existingRows.length === 0) {
      return res.status(404).json({ success: false, message: "Book not found." });
    }

    const existing = existingRows[0];
    const { title, author, category, price, image, pdf_url, description, status } = req.body;

    const nextTitle = title !== undefined ? String(title).trim() : existing.title;
    const nextAuthor = author !== undefined ? String(author).trim() : existing.author;
    if (!nextTitle || !nextAuthor) {
      return res.status(400).json({ success: false, message: "Title and author cannot be empty." });
    }

    let nextPrice = existing.price;
    if (price !== undefined && price !== "") {
      const parsed = parseFloat(price);
      if (isNaN(parsed) || parsed < 0) {
        return res.status(400).json({ success: false, message: "Price must be a valid non-negative number." });
      }
      nextPrice = parsed;
    }

    const nextCategory = category !== undefined && String(category).trim() ? String(category).trim() : existing.category;
    let nextCategoryId = existing.category_id ?? null;
    try {
      const [catRows] = await pool.query("SELECT id FROM categories WHERE LOWER(name) = LOWER(?) LIMIT 1", [nextCategory]);
      if (catRows.length > 0) nextCategoryId = catRows[0].id;
    } catch (e) {}

    const nextImage = image !== undefined ? (String(image).trim() || existing.image) : existing.image;
    const nextPdfUrl = pdf_url !== undefined
      ? (String(pdf_url).trim() ? path.basename(String(pdf_url).trim()) : null)
      : existing.pdf_url;
    const nextDescription = description !== undefined ? String(description).trim() : existing.description;
    const nextStatus = status !== undefined && (status === "active" || status === "inactive") ? status : existing.status;

    const sql = `
      UPDATE books
      SET title = ?,
          author = ?,
          category = ?,
          category_id = ?,
          price = ?,
          image = ?,
          pdf_url = ?,
          description = ?,
          status = ?
      WHERE id = ?
    `;

    await pool.query(sql, [
      nextTitle,
      nextAuthor,
      nextCategory,
      nextCategoryId,
      nextPrice,
      nextImage,
      nextPdfUrl,
      nextDescription,
      nextStatus,
      id
    ]);

    res.json({ success: true, message: "Book updated successfully ✅" });
  } catch (err) {
    console.error("Update Book Error:", err);
    res.status(500).json({ success: false, message: "Error updating book." });
  }
};

app.put("/api/books/:id", authenticateToken, requireAdmin, updateBookHandler);
app.put("/updateBook/:id", authenticateToken, requireAdmin, updateBookHandler);
app.put("/update-book/:id", authenticateToken, requireAdmin, updateBookHandler);

// DELETE /api/books/:id (Delete Book - Admin Only)
const deleteBookHandler = async (req, res) => {
  try {
    const id = req.params.id;
    const [result] = await pool.query("DELETE FROM books WHERE id = ?", [id]);

    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: "Book not found." });
    }

    res.json({ success: true, message: "Book deleted successfully 🗑️" });
  } catch (err) {
    console.error("Delete Book Error:", err);
    res.status(500).json({ success: false, message: "Error deleting book." });
  }
};

app.delete("/api/books/:id", authenticateToken, requireAdmin, deleteBookHandler);
app.delete("/deleteBook/:id", authenticateToken, requireAdmin, deleteBookHandler);
app.delete("/delete-book/:id", authenticateToken, requireAdmin, deleteBookHandler);


// ============================================================
// 3. CATEGORIES API ROUTES
// ============================================================
app.get("/api/categories", async (req, res) => {
  try {
    const [categories] = await pool.query(`
      SELECT c.*,
        (SELECT COUNT(*) FROM books b
         WHERE LOWER(b.category) = LOWER(c.name)
           AND (b.status = 'active' OR b.status IS NULL OR b.status = '')) AS book_count
      FROM categories c
      ORDER BY c.name ASC
    `);
    res.json({ success: true, categories });
  } catch (err) {
    res.status(500).json({ success: false, message: "Error fetching categories." });
  }
});

app.post("/api/categories", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { name } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: "Category name is required." });
    }
    const cleanName = String(name).trim();
    const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "category";

    const [existing] = await pool.query("SELECT id FROM categories WHERE LOWER(name) = LOWER(?) OR slug = ?", [cleanName, slug]);
    if (existing.length > 0) {
      return res.status(409).json({ success: false, message: "Category already exists." });
    }

    const [result] = await pool.query("INSERT INTO categories (name, slug) VALUES (?, ?)", [cleanName, slug]);
    res.status(201).json({ success: true, message: "Category created ✅", categoryId: result.insertId });
  } catch (err) {
    console.error("Add Category Error:", err);
    res.status(500).json({ success: false, message: "Failed to create category." });
  }
});

app.delete("/api/categories/:id", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const [result] = await pool.query("DELETE FROM categories WHERE id = ?", [req.params.id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: "Category not found." });
    }
    res.json({ success: true, message: "Category deleted 🗑️" });
  } catch (err) {
    console.error("Delete Category Error:", err);
    res.status(500).json({ success: false, message: "Failed to delete category." });
  }
});


// ============================================================
// 4. PURCHASES API ROUTES
// ============================================================

// POST /api/purchases (Buy Book - Users Only)
const buyBookHandler = async (req, res) => {
  try {
    if (req.user.role === "admin") {
      return res.status(403).json({
        success: false,
        message: "Administrators cannot purchase books. You already have full read and download access."
      });
    }

    const { bookId } = req.body;
    const userId = req.user.id;
    const email = req.user.email;

    if (!bookId) {
      return res.status(400).json({ success: false, message: "Book ID is required." });
    }

    // Fetch book details from MySQL
    const [books] = await pool.query(
      "SELECT * FROM books WHERE id = ? AND (status = 'active' OR status IS NULL OR status = '')",
      [bookId]
    );

    if (books.length === 0) {
      return res.status(404).json({ success: false, message: "Book not found or unavailable." });
    }

    const book = books[0];

    const [existing] = await pool.query(
      "SELECT id FROM purchases WHERE (user_id = ? OR email = ?) AND book_id = ?",
      [userId, email, book.id]
    );

    if (existing.length > 0) {
      return res.json({
        success: true,
        alreadyOwned: true,
        message: "You already own this book!",
        purchaseId: existing[0].id,
        book
      });
    }

    const sql = `
      INSERT INTO purchases (user_id, email, book_id, book_title, price, payment_status, order_status)
      VALUES (?, ?, ?, ?, ?, 'completed', 'completed')
    `;

    const [result] = await pool.query(sql, [userId, email, book.id, book.title, book.price]);

    return res.status(201).json({
      success: true,
      message: "Purchase success ✅",
      purchaseId: result.insertId,
      book
    });
  } catch (err) {
    console.error("Purchase Error:", err);
    res.status(500).json({ success: false, message: "Failed to record purchase in database." });
  }
};

app.post("/api/purchases", authenticateToken, buyBookHandler);
app.post("/buyBook", authenticateToken, buyBookHandler);
app.post("/buy-book", authenticateToken, buyBookHandler);

// GET /api/purchases/my (Get Logged-in User Purchases)
const getMyBooksHandler = async (req, res) => {
  try {
    const email = req.user.email;

    const sql = `
      SELECT books.*, purchases.id as purchase_id, purchases.purchase_date, purchases.price as purchase_price,
             purchases.payment_status, purchases.order_status
      FROM books
      JOIN purchases ON books.id = purchases.book_id
      WHERE purchases.email = ? OR purchases.user_id = ?
      ORDER BY purchases.purchase_date DESC
    `;

    const [myBooks] = await pool.query(sql, [email, req.user.id]);
    res.json(myBooks);
  } catch (err) {
    console.error("Get My Books Error:", err.message);
    res.json([]);
  }
};

app.get("/api/purchases/my", authenticateToken, getMyBooksHandler);
app.get("/myBooks/:email", authenticateToken, getMyBooksHandler);

// GET /api/purchases/all (Admin View All Purchases)
app.get("/api/purchases/all", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const sql = `
      SELECT purchases.*,
             users.name as user_name,
             COALESCE(NULLIF(purchases.book_title, ''), books.title, 'Unknown Book') as book_title
      FROM purchases
      LEFT JOIN users ON purchases.user_id = users.id
      LEFT JOIN books ON purchases.book_id = books.id
      ORDER BY purchases.purchase_date DESC, purchases.id DESC
    `;
    const [purchases] = await pool.query(sql);
    res.json({ success: true, purchases });
  } catch (err) {
    res.status(500).json({ success: false, message: "Failed to load purchases history." });
  }
});



// ============================================================
// 5. SECURE DOWNLOAD / VIEW PDF ROUTE
// ============================================================
// GET /api/downloads/:bookId?view=1   → inline view (for PDF viewer)
// GET /api/downloads/:bookId          → attachment download
app.get("/api/downloads/:bookId", authenticateToken, async (req, res) => {
  try {
    const bookId = req.params.bookId;
    const userId = req.user.id;
    const email = req.user.email;
    const viewMode = req.query.view === "1"; // inline view vs download

    // Verify ownership or admin privilege
    if (req.user.role !== "admin") {
      try {
        const [purchases] = await pool.query(
          "SELECT id FROM purchases WHERE (user_id = ? OR email = ?) AND book_id = ?",
          [userId, email, bookId]
        );
        if (purchases.length === 0) {
          return res.status(403).json({ success: false, message: "Access denied. You must purchase this book before downloading." });
        }
      } catch (dbErr) {
        console.error("Purchase check error:", dbErr.message);
        return res.status(500).json({ success: false, message: "Error verifying purchase." });
      }
    }

    // Fetch book record from DB
    let book = null;
    try {
      const [books] = await pool.query("SELECT * FROM books WHERE id = ?", [bookId]);
      if (books.length > 0) book = books[0];
    } catch (dbErr) {
      console.error("Book fetch error:", dbErr.message);
    }

    if (!book) {
      return res.status(404).json({ success: false, message: "Book not found." });
    }

    // --- Resolve PDF file path ---
    // pdf_url stored in DB can be:
    //   (a) A relative filename like "pythonbook.pdf" or "pdf/pythonbook.pdf"
    //   (b) null/empty — no PDF assigned yet
    //
    // All real PDFs must be placed in: <project>/client/pdf/

    const pdfDir = path.join(__dirname, "client", "pdf");

    if (!book.pdf_url || book.pdf_url.trim() === "" || book.pdf_url === "sample.pdf") {
      return res.status(404).json({
        success: false,
        message: `No PDF file is assigned to "${book.title}" yet. ` +
          `Place your PDF in the server's "client/pdf/" folder, then update ` +
          `the book's pdf_url field in the admin panel with the filename (e.g. "pythonbook.pdf").`
      });
    }

    // Strip any directory traversal attempts and leading path separators
    const rawFilename = path.basename(book.pdf_url.trim());
    const pdfPath = path.join(pdfDir, rawFilename);

    // Safety check: resolved path must stay inside pdfDir
    const resolvedPath = path.resolve(pdfPath);
    const resolvedPdfDir = path.resolve(pdfDir);
    if (!resolvedPath.startsWith(resolvedPdfDir + path.sep) && resolvedPath !== resolvedPdfDir) {
      return res.status(400).json({ success: false, message: "Invalid PDF path." });
    }

    // Check file exists
    const fs = require("fs");
    if (!fs.existsSync(resolvedPath)) {
      return res.status(404).json({
        success: false,
        message: `PDF file "${rawFilename}" not found on server. ` +
          `Please place the file in the server's "client/pdf/" folder.`
      });
    }

    // Determine safe filename for Content-Disposition header
    const safeTitle = book.title.replace(/[^\w\s-]/g, "").replace(/\s+/g, "_");
    const disposition = viewMode
      ? `inline; filename="${safeTitle}.pdf"`
      : `attachment; filename="${safeTitle}.pdf"`;

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", disposition);
    res.setHeader("Cache-Control", "private, no-cache");

    // Stream the file to client
    const fileStream = fs.createReadStream(resolvedPath);
    fileStream.on("error", (streamErr) => {
      console.error("PDF stream error:", streamErr.message);
      if (!res.headersSent) {
        res.status(500).json({ success: false, message: "Error streaming PDF file." });
      }
    });
    fileStream.pipe(res);

  } catch (err) {
    console.error("Download Error:", err);
    res.status(500).json({ success: false, message: "Failed to process book download." });
  }
});

// GET /api/books/:id/pdf-status  → Check if a PDF file is assigned & exists (no auth for preview)
app.get("/api/books/:id/pdf-status", async (req, res) => {
  try {
    const [books] = await pool.query("SELECT id, title, pdf_url FROM books WHERE id = ?", [req.params.id]);
    if (books.length === 0) return res.status(404).json({ success: false, exists: false });
    const book = books[0];
    if (!book.pdf_url || book.pdf_url.trim() === "" || book.pdf_url === "sample.pdf") {
      return res.json({ success: true, exists: false, message: "No PDF assigned." });
    }
    const fs = require("fs");
    const pdfPath = path.join(__dirname, "client", "pdf", path.basename(book.pdf_url.trim()));
    const exists = fs.existsSync(pdfPath);
    res.json({ success: true, exists, filename: path.basename(book.pdf_url) });
  } catch (err) {
    res.status(500).json({ success: false, exists: false });
  }
});



// ============================================================
// 6. PROFILE API ROUTES
// ============================================================
app.get("/api/profile", authenticateToken, async (req, res) => {
  try {
    const [users] = await pool.query(
      "SELECT id, name, email, role, created_at FROM users WHERE id = ?",
      [req.user.id]
    );

    if (users.length === 0) {
      return res.status(404).json({ success: false, message: "Profile not found." });
    }

    const [purchases] = await pool.query(
      "SELECT COUNT(*) as count FROM purchases WHERE user_id = ? OR email = ?",
      [req.user.id, req.user.email]
    );

    res.json({
      success: true,
      user: users[0],
      purchaseCount: purchases[0].count
    });
  } catch (err) {
    res.status(500).json({ success: false, message: "Error fetching profile." });
  }
});

app.put("/api/profile", authenticateToken, async (req, res) => {
  try {
    const { name, password } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: "Name is required." });
    }

    let sql = "UPDATE users SET name = ?";
    const params = [name.trim()];

    if (password !== undefined && password !== "") {
      if (String(password).length < 6) {
        return res.status(400).json({ success: false, message: "New password must be at least 6 characters long." });
      }
      const hash = await bcrypt.hash(String(password), 10);
      sql += ", password = ?";
      params.push(hash);
    }

    sql += " WHERE id = ?";
    params.push(req.user.id);

    await pool.query(sql, params);

    res.json({ success: true, message: "Profile updated successfully ✅" });
  } catch (err) {
    res.status(500).json({ success: false, message: "Failed to update profile." });
  }
});


// ============================================================
// 7. ADMIN MANAGEMENT & STATS API ROUTES
// ============================================================
app.get("/api/admin/stats", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const [[usersCount]] = await pool.query("SELECT COUNT(*) as count FROM users");
    const [[booksCount]] = await pool.query("SELECT COUNT(*) as count FROM books");
    const [[purchasesCount]] = await pool.query("SELECT COUNT(*) as count FROM purchases");
    const [[revenueSum]] = await pool.query("SELECT COALESCE(SUM(price), 0) as total FROM purchases");

    const [recentUsers] = await pool.query(
      "SELECT id, name, email, role, created_at FROM users ORDER BY id DESC LIMIT 5"
    );

    const [recentPurchases] = await pool.query(`
      SELECT purchases.*,
             users.name as user_name,
             COALESCE(NULLIF(purchases.book_title, ''), books.title, 'Unknown Book') as book_title
      FROM purchases
      LEFT JOIN users ON purchases.user_id = users.id
      LEFT JOIN books ON purchases.book_id = books.id
      ORDER BY purchases.id DESC LIMIT 5
    `);

    res.json({
      success: true,
      stats: {
        totalUsers: usersCount.count,
        totalBooks: booksCount.count,
        totalPurchases: purchasesCount.count,
        totalRevenue: parseFloat(revenueSum.total).toFixed(2),
        recentUsers,
        recentPurchases
      }
    });
  } catch (err) {
    console.error("Admin Stats Error:", err);
    res.status(500).json({ success: false, message: "Error fetching admin stats." });
  }
});

// GET /api/admin/books (All books with purchase count & PDF disk verification)
app.get("/api/admin/books", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const [books] = await pool.query(`
      SELECT books.*,
        (SELECT COUNT(*) FROM purchases p WHERE p.book_id = books.id) AS purchase_count
      FROM books
      ORDER BY books.id DESC
    `);

    const pdfDir = path.join(__dirname, "client", "pdf");
    const enriched = books.map(book => {
      const cleanPdf = book.pdf_url && book.pdf_url.trim() !== "" && book.pdf_url !== "sample.pdf"
        ? path.basename(book.pdf_url.trim())
        : null;
      const pdfExists = cleanPdf ? fs.existsSync(path.join(pdfDir, cleanPdf)) : false;
      return { ...book, pdf_exists: pdfExists };
    });

    res.json({ success: true, books: enriched });
  } catch (err) {
    console.error("Admin Books Error:", err);
    res.status(500).json({ success: false, message: "Failed to load admin books." });
  }
});

// GET /api/admin/pdfs (List real PDF files stored in client/pdf/)
app.get("/api/admin/pdfs", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const pdfDir = path.join(__dirname, "client", "pdf");
    const [books] = await pool.query("SELECT id, title, pdf_url FROM books");

    const files = fs.existsSync(pdfDir)
      ? fs.readdirSync(pdfDir).filter(f => f.toLowerCase().endsWith(".pdf"))
      : [];

    const pdfs = files.map(filename => {
      const fullPath = path.join(pdfDir, filename);
      const stat = fs.statSync(fullPath);
      const assignedBooks = books
        .filter(b => b.pdf_url && path.basename(b.pdf_url.trim()) === filename)
        .map(b => ({ id: b.id, title: b.title }));

      return {
        filename,
        sizeBytes: stat.size,
        sizeMB: (stat.size / (1024 * 1024)).toFixed(2),
        updatedAt: stat.mtime,
        assignedBooks
      };
    });

    res.json({ success: true, pdfs });
  } catch (err) {
    console.error("Admin PDFs Error:", err);
    res.status(500).json({ success: false, message: "Failed to list PDF files." });
  }
});

// GET /api/admin/users (List users without exposing password/tokens)
app.get("/api/admin/users", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const [users] = await pool.query(`
      SELECT u.id, u.name, u.email, u.role, u.created_at,
        (SELECT COUNT(*) FROM purchases p WHERE p.user_id = u.id OR p.email = u.email) AS purchase_count,
        (SELECT COALESCE(SUM(p.price), 0) FROM purchases p WHERE p.user_id = u.id OR p.email = u.email) AS total_spent
      FROM users u
      ORDER BY u.id DESC
    `);
    res.json({ success: true, users });
  } catch (err) {
    console.error("Admin Users Error:", err);
    res.status(500).json({ success: false, message: "Failed to load users." });
  }
});

// PATCH /api/admin/users/:id/role (Update user role)
app.patch("/api/admin/users/:id/role", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const targetId = Number(req.params.id);
    const { role } = req.body;

    if (role !== "user" && role !== "admin") {
      return res.status(400).json({ success: false, message: "Role must be 'user' or 'admin'." });
    }
    if (targetId === req.user.id) {
      return res.status(400).json({ success: false, message: "You cannot change your own role while logged in." });
    }

    const [result] = await pool.query("UPDATE users SET role = ? WHERE id = ?", [role, targetId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    res.json({ success: true, message: `User role updated to ${role} ✅` });
  } catch (err) {
    console.error("Update User Role Error:", err);
    res.status(500).json({ success: false, message: "Failed to update user role." });
  }
});

// DELETE /api/admin/users/:id (Delete user account)
app.delete("/api/admin/users/:id", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const targetId = Number(req.params.id);
    if (targetId === req.user.id) {
      return res.status(400).json({ success: false, message: "You cannot delete your own active admin account." });
    }

    const [result] = await pool.query("DELETE FROM users WHERE id = ?", [targetId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    res.json({ success: true, message: "User removed successfully 🗑️" });
  } catch (err) {
    console.error("Delete User Error:", err);
    res.status(500).json({ success: false, message: "Failed to delete user." });
  }
});


// Health Check Route
app.get("/api/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ success: true, status: "ok", database: "connected" });
  } catch (err) {
    res.status(500).json({ success: false, status: "error", database: "disconnected" });
  }
});

// Catch-all route to serve client index.html for SPA/HTML navigation (Express 5 compatible)
app.use((req, res) => {
  if (req.path.startsWith("/api/")) {
    return res.status(404).json({ success: false, message: "API endpoint not found." });
  }
  res.sendFile(path.join(__dirname, "client", "index.html"));
});


// Initialize DB then Start Server
initDatabase().finally(() => {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT} 🚀`);
  });
});