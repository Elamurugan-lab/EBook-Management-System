# E-Book Management Platform 📚

A modern, full-stack, responsive E-Book Management & Digital Publishing web application built with **Node.js, Express.js, MySQL, Bootstrap 5, and Vanilla JavaScript**.

---

## 🌟 Key Features

### 🔐 Authentication & Security
- **JWT (JSON Web Token)** session management.
- **`bcryptjs`** password hashing (no plain-text passwords stored).
- **Role-Based Access Control (RBAC)**: `admin` and `user` roles.
- **Environment Variables**: Confidential database credentials & secrets configured via `.env`.
- **Parameterized SQL Queries**: Complete protection against SQL Injection.

### 📖 Storefront & Reader Experience
- **Interactive Landing Page (`index.html`)**: Hero section, featured books grid, category selector, platform metrics.
- **Search & Category Filter (`dashboard.html`)**: Real-time server-side search by title, author, or keyword, and filtering by category.
- **Book Details Page (`book-details.html`)**: Covers, ratings, metadata, and dynamic action buttons (**Buy Now** vs **Download PDF** for owners).
- **Checkout Flow (`checkout.html`)**: Instant order summary and demo digital transaction handling.
- **User Library & Profile (`profile.html`)**: Manage personal details, view purchase history, and download owned e-books.

### 🛡️ Administrator Panel (`admin.html`)
- **Real-Time Analytics Widgets**: Total Users, Total Books, Total Orders, Total Revenue.
- **Complete Book Inventory CRUD**: Add, Edit, Delete books with modal dialogs and confirmation alerts.
- **Purchase Ledger**: Audit logs of all customer purchases across the platform.

---

## 🏗️ Technology Stack

- **Frontend**: HTML5, CSS3 (Modern Glassmorphism & Responsive Grids), Bootstrap 5, FontAwesome 6, Vanilla JavaScript.
- **Backend**: Node.js, Express.js (RESTful API architecture).
- **Database**: MySQL (`mysql2/promise` connection pool).
- **Authentication**: `bcryptjs` + `jsonwebtoken`.

---

## 🚀 Quick Setup & Installation Guide

### 1. Prerequisites
- Node.js (v16+ recommended)
- MySQL Server installed and running locally

### 2. Database Initialization
1. Start your local MySQL service.
2. Import the database schema and initial seed data by running:
   ```bash
   mysql -u root -p < database.sql
   ```
   *Or execute the statements in `database.sql` inside your MySQL workbench / phpMyAdmin.*

### 3. Environment Configuration
Copy `.env.example` to `.env` in the project root and fill in your credentials:
```env
PORT=5000
NODE_ENV=development
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=ebook
DB_SSL=false
JWT_SECRET=your_long_random_jwt_secret
CORS_ORIGIN=
```
> Never commit `.env` to GitHub. It is excluded by `.gitignore`.

### 4. Install Dependencies & Start Server
```bash
npm install
npm start
```
The server will initialize on **`http://localhost:5000`** and automatically verify/create database tables on startup.

---



- **User Registration**:
  - You can register new user accounts directly on `register.html`.

---

## 📡 REST API Reference Overview

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register new user account |
| `POST` | `/api/auth/login` | Public | Authenticate user & return JWT token |
| `GET` | `/api/auth/me` | User / Admin | Get current authenticated profile |
| `GET` | `/api/books` | Public | List books with optional `search` and `category` filters |
| `GET` | `/api/books/:id` | Public | Get single book details |
| `POST` | `/api/books` | Admin | Add new book to inventory |
| `PUT` | `/api/books/:id` | Admin | Update existing book details |
| `DELETE` | `/api/books/:id` | Admin | Delete book from inventory |
| `GET` | `/api/categories` | Public | List book categories |
| `POST` | `/api/purchases` | User / Admin | Complete book checkout & save order |
| `GET` | `/api/purchases/my` | User / Admin | Fetch logged-in user's purchased books |
| `GET` | `/api/purchases/all` | Admin | Fetch overall platform purchase history |
| `GET` | `/api/downloads/:bookId` | Verified Purchaser / Admin | Secure stream download (`?view=1` for inline view) |
| `GET` | `/api/books/:id/pdf-status` | Public | Check if book PDF exists on server |
| `GET` | `/api/admin/stats` | Admin | Get analytics metrics overview |
| `GET` | `/api/health` | Public | Server and MySQL health check |

---

## 📂 Project Structure

```
e-book/
├── client/
│   ├── index.html        # Public Landing Page
│   ├── login.html        # Login Page
│   ├── register.html     # Registration Page
│   ├── dashboard.html    # User Dashboard & Search
│   ├── admin.html        # Admin Dashboard & Inventory Manager
│   ├── book-details.html # Book Details & Purchase/Download View
│   ├── checkout.html     # Order Checkout Summary Page
│   ├── profile.html      # User Profile & My E-Book Library
│   ├── add-book.html     # Standalone Add Book Page
│   ├── view-books.html   # Standalone Books Table Page
│   ├── style.css         # Custom CSS Design System
│   └── script.js         # Core Client Utility & API Handler
├── database.sql          # MySQL Database Schema & Seed Script
├── server.js             # Express REST API & Database Middleware
├── package.json          # Node Dependencies & Scripts
├── .env                  # Environment Configuration (Git-Ignored)
├── .env.example          # Environment Template
└── README.md             # Documentation
```
