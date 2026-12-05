
# 🚀 EnterprisePilot AI
### Agentic Enterprise Operations & Workflow Automation Platform

EnterprisePilot AI is an AI-powered enterprise operations platform designed to simplify HR processes, automate employee workflows, and provide intelligent access to organizational knowledge through conversational AI.

Built using React, TypeScript, Node.js, Express.js, and Google Gemini, the platform combines AI assistance, Retrieval-Augmented Generation (RAG), workflow automation, role-based access control, human-in-the-loop approvals, and audit logging.

## ✨ Key Features

- **AI Enterprise Assistant:** Conversational AI powered by Google Gemini for understanding employee requests and providing contextual responses.
- **RAG Knowledge Management:** Document processing, semantic embeddings, hybrid retrieval, and policy-based responses.
- **Workflow Automation:** AI-driven workflow execution, business rule validation, and automated HR operations.
- **Leave Management:** Leave requests, balance tracking, eligibility validation, and conflict detection.
- **Human-in-the-Loop Approvals:** Manager and HR approval workflows with controlled execution.
- **Expense Management:** Employee expense claim submission and management.
- **Authentication & Security:** JWT authentication, bcrypt password hashing, and Role-Based Access Control (RBAC).
- **Analytics Dashboard:** Employee dashboards, approval tracking, and workflow insights.
- **Audit Logging:** SHA-256 hash-chained audit records and operation traceability.

## 🛠️ Tech Stack

| Category | Technologies |
|---|---|
| Frontend | React 19, TypeScript |
| Build Tool | Vite |
| Styling | Tailwind CSS |
| Backend | Node.js, Express.js |
| AI Integration | Google Gemini API |
| RAG | Gemini Embeddings, Hybrid Retrieval, Cosine Similarity, MMR |
| Authentication | JWT, bcryptjs, Cookie Parser |
| Validation | Zod |
| Data Visualization | Recharts |
| File Processing | Multer |
| Package Manager | npm |

## 🏗️ System Architecture

```text
             React + TypeScript
                     |
                     v
               Express Backend
                     |
          +----------+----------+
          |          |          |
          v          v          v
       Gemini AI   RAG Engine  HR Workflows
          |          |          |
          +----------+----------+
                     |
                     v
               Data Storage
```

## 📂 Project Structure

```text
EnterprisePilot-AI/
│
├── docs/
├── server/
│   ├── agent.ts
│   ├── auth.ts
│   ├── audit.ts
│   ├── gemini.ts
│   ├── leave.ts
│   ├── rag.ts
│   └── store.ts
│
├── src/
│   ├── components/
│   ├── lib/
│   ├── shared/
│   └── App.tsx
│
├── server.ts
├── package.json
├── tsconfig.json
├── vite.config.ts
└── README.md
```

## ⚙️ Getting Started

### Prerequisites

- Node.js 22+
- npm
- Google Gemini API Key

### 1. Clone the Repository

```bash
git clone https://github.com/Swetapanigrahy/EnterprisePilot-AI.git
cd EnterprisePilot-AI
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Create a `.env` file in the root directory.

```env
PORT=3000
GEMINI_API_KEY=your_gemini_api_key
JWT_SECRET=your_secure_random_secret
```

Keep your API keys and secrets private. Never commit your `.env` file to GitHub.

### 4. Run Locally

```bash
npm run dev
```

### 5. Build for Production

```bash
npm run build
```

## ☁️ Deployment on Render

EnterprisePilot AI is deployed using **Render Web Services** with the Node.js runtime.

| Configuration | Value |
|---|---|
| Service Type | Web Service |
| Runtime | Node |
| Region | Singapore |
| Branch | main |
| Build Command | `npm install --include=dev && npm run build` |
| Start Command | `npm start` |
| Instance Type | Free (testing) |

### Environment Variables

Configure the following in your Render dashboard:

```env
NODE_VERSION=22
NODE_ENV=production
GEMINI_API_KEY=your_gemini_api_key
JWT_SECRET=your_secure_random_secret
```

Add any other environment variables required by your application.

## 🔐 User Roles

- **Employee:** Submit leave requests, manage expenses, and access organizational policies.
- **Manager:** Review and approve employee requests.
- **HR Admin:** Manage HR operations, policies, and administrative workflows.

## 🔒 Security

- JWT-based authentication.
- Password hashing using bcrypt.
- Role-Based Access Control.
- Protected API endpoints.
- Input validation using Zod.
- AI request rate limiting.
- Human approval for sensitive operations.
- Hash-chained audit logging.
- Environment-based secret management.

## 🚀 Future Enhancements

- Production-grade database integration.
- Advanced enterprise AI agent orchestration.
- Enterprise Single Sign-On (SSO).
- Enhanced monitoring and observability.
- Scalable cloud infrastructure.

## 👩‍💻 Author

**Sweta Rani Panigrahy**

Software Developer | Computer Science Engineering Graduate

- GitHub: [Swetapanigrahy](https://github.com/Swetapanigrahy)
- LinkedIn: [Sweta Panigrahy](https://www.linkedin.com/in/sweta-panigrahy/)

---

⭐ If you find this project interesting, consider giving it a star!

**Built with ❤️ using AI, Full-Stack Development, and Enterprise Workflow Automation.**
