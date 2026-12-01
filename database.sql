-- ============================================================
-- E-Book Management System Database Schema & Initial Seed Data
-- Database: `ebook`
-- ============================================================

CREATE DATABASE IF NOT EXISTS `ebook`;
USE `ebook`;

-- 1. USERS TABLE
CREATE TABLE IF NOT EXISTS `users` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(255) NOT NULL,
  `email` VARCHAR(255) NOT NULL UNIQUE,
  `password` VARCHAR(255) NOT NULL,
  `role` ENUM('user', 'admin') NOT NULL DEFAULT 'user',
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 2. CATEGORIES TABLE
CREATE TABLE IF NOT EXISTS `categories` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(100) NOT NULL UNIQUE,
  `slug` VARCHAR(100) NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 3. BOOKS TABLE
CREATE TABLE IF NOT EXISTS `books` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `title` VARCHAR(255) NOT NULL,
  `author` VARCHAR(255) NOT NULL,
  `category` VARCHAR(100) NOT NULL DEFAULT 'General',
  `category_id` INT DEFAULT NULL,
  `price` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `image` TEXT,
  `pdf_url` TEXT,
  `description` TEXT,
  `published_date` DATE DEFAULT NULL,
  `status` ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 4. PURCHASES TABLE
CREATE TABLE IF NOT EXISTS `purchases` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT DEFAULT NULL,
  `email` VARCHAR(255) NOT NULL,
  `book_id` INT NOT NULL,
  `book_title` VARCHAR(255) NOT NULL,
  `price` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `payment_status` VARCHAR(50) DEFAULT 'completed',
  `order_status` VARCHAR(50) DEFAULT 'completed',
  `purchase_date` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- SEED CATEGORIES
INSERT IGNORE INTO `categories` (`id`, `name`, `slug`) VALUES
(1, 'Programming', 'programming'),
(2, 'Technology', 'technology'),
(3, 'Science', 'science'),
(4, 'Business', 'business'),
(5, 'Fiction', 'fiction'),
(6, 'Education', 'education'),
(7, 'Self Development', 'self-development'),
(8, 'Computer Science', 'computer-science'),
(9, 'Other', 'other');

-- Admin account should be created securely during setup.

-- SEED SAMPLE BOOKS
INSERT IGNORE INTO `books` (`id`, `title`, `author`, `category`, `category_id`, `price`, `image`, `pdf_url`, `description`, `published_date`, `status`) VALUES
(1, 'Mastering Python 3', 'Guido Van Rossum', 'Programming', 1, 29.99, 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=500', 'sample-python.pdf', 'Complete guide to advanced Python data structures, async programming, and object oriented architecture.', '2025-01-15', 'active'),
(2, 'Clean Code Architecture', 'Robert C. Martin', 'Computer Science', 8, 34.50, 'https://images.unsplash.com/photo-1532012197267-da84d127e765?w=500', 'sample-cleancode.pdf', 'Learn software craftsmanship, code refactoring, testing strategies, and modular application design.', '2024-11-20', 'active'),
(3, 'Fullstack Web Development with Node & React', 'Sarah Jenkins', 'Technology', 2, 39.99, 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=500', 'sample-fullstack.pdf', 'Master front-end components, REST APIs, GraphQL, database modeling, and cloud deployments.', '2025-02-10', 'active'),
(4, 'Database Systems & SQL Optimization', 'Michael Stonebraker', 'Computer Science', 8, 27.00, 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=500', 'sample-dbms.pdf', 'In-depth database design, relational algebra, indexing, query execution planning, and transactions.', '2024-08-05', 'active'),
(5, 'The Modern Tech Startup Guide', 'Alex Hormozi', 'Business', 4, 19.99, 'https://images.unsplash.com/photo-1507842217343-583bb7270b66?w=500', 'sample-startup.pdf', 'Actionable strategies for scaling technology startups, product market fit, and fundraising.', '2025-03-01', 'active');
