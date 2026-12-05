
# 🚀 EnterprisePilot AI
### Agentic Enterprise Operations & Workflow Automation Platform

EnterprisePilot AI is an AI-powered enterprise operations platform designed to simplify HR processes, automate employee workflows, and provide intelligent access to organizational knowledge through conversational AI.

Built using React, TypeScript, Node.js, Express.js, and Google Gemini, it combines AI-powered assistance, Retrieval-Augmented Generation (RAG), intelligent workflow automation, role-based access control, human-in-the-loop approvals, and audit logging into a unified enterprise platform.

---

## ✨ Key Features

### 🤖 AI-Powered Enterprise Assistant
- Conversational AI assistant powered by Google Gemini.
- Intelligent employee request understanding and intent recognition.
- Context-aware responses using organizational knowledge.
- Structured AI-assisted workflow execution.
- Conversation and workflow context management.

### 📚 Retrieval-Augmented Generation (RAG)
- Upload and manage enterprise policy documents.
- Extract and process document content.
- Automatic document chunking.
- Semantic embeddings using Gemini.
- Hybrid semantic and lexical retrieval.
- Cosine similarity-based document matching.
- Maximum Marginal Relevance (MMR) for retrieval diversity.
- Context-grounded AI responses with source references.

### 🔄 Intelligent Workflow Automation
- AI-powered intent detection.
- Structured workflow execution.
- Automated leave eligibility validation.
- Employee leave balance verification.
- Department scheduling conflict detection.
- Policy-based business rule validation.
- Human approval for sensitive operations.
- Workflow checkpointing and recovery.

### 🏖️ Employee Leave Management
- Submit leave requests.
- View employee leave balances.
- Track leave request statuses.
- Support multiple leave categories.
- Validate leave eligibility and policies.
- Detect overlapping leave requests.
- Manage leave cancellations.

### ✅ Human-in-the-Loop Approval System
- Manager and HR approval workflows.
- Approve, edit, or reject requests.
- Human confirmation before sensitive operations.
- Approval checkpoints and workflow state management.
- Role-based approval permissions.

### 💼 Expense Management
- Submit employee expense claims.
- Manage expense information.
- Categorize business expenses.
- Support expense-related workflows.

### 🔐 Authentication & Security
- JWT-based authentication.
- Password hashing using bcrypt.
- Role-Based Access Control (RBAC).
- Employee, Manager, and HR Admin roles.
- Protected API endpoints.
- Secure authentication cookies.
- Input validation using Zod.
- Rate limiting for AI agent operations.

### 📊 Enterprise Dashboard & Analytics
- Employee dashboard.
- Manager and HR administration dashboards.
- Leave balance analytics.
- Pending approval tracking.
- AI agent execution metrics.
- Knowledge base statistics.
- Workflow insights.

### 🧾 Audit Logging & Traceability
- Track important enterprise operations.
- Record AI agent execution activity.
- Maintain workflow execution history.
- SHA-256 hash-chained audit records.
- Audit-chain verification.
- Sensitive information redaction.

---

## 🛠️ Technology Stack

| Category | Technologies |
|---|---|
| Frontend | React 19, TypeScript |
| Build Tool | Vite |
| Styling | Tailwind CSS |
| Backend | Node.js, Express.js |
| AI Integration | Google Gemini API |
| AI & RAG | Gemini Embeddings, Hybrid Retrieval, Cosine Similarity, MMR |
| Authentication | JWT, bcryptjs, Cookie Parser |
| Validation | Zod |
| Data Visualization | Recharts |
| File Processing | Multer |
| Animations | Motion |
| Package Manager | Bun |

---

## 🏗️ System Architecture

EnterprisePilot AI follows a full-stack architecture connecting the frontend, backend APIs, AI services, knowledge retrieval engine, and enterprise workflow execution layer.

```text
                  ┌────────────────────────┐
                  │      React Frontend    │
                  │    TypeScript + Vite   │
                  └────────────┬───────────┘
                               │
                               ▼
                  ┌────────────────────────┐
                  │     Express Backend   │
                  │      REST APIs        │
                  │   Authentication      │
                  └────────────┬───────────┘
                               │
             ┌─────────────────┼─────────────────┐
             │                 │                 │
             ▼                 ▼                 ▼
      ┌────────────┐    ┌────────────┐    ┌──────────────┐
      │ Gemini AI  │    │ RAG Engine │    │ HR Workflow  │
      │ Integration│    │            │    │ Automation   │
      └────────────┘    └────────────┘    └──────────────┘
                               │
                               ▼
                  ┌────────────────────────┐
                  │    Data Persistence    │
                  │ Users, Documents,      │
                  │ Workflows & Audit Logs │
                  └────────────────────────┘
```

### AI Workflow Execution

1. Understand the employee's request.
2. Identify the intended workflow.
3. Retrieve relevant organizational policies.
4. Verify employee information and entitlements.
5. Validate applicable business rules.
6. Check approval requirements.
7. Request human approval when necessary.
8. Execute the authorized operation.
9. Record the operation in the audit log.
10. Return a contextual response to the employee.

---

## 📂 Project Structure

```text
EnterprisePilot-AI/
│
├── docs/
│   └── Documentation files
│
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
├── bun.lock
├── tsconfig.json
├── vite.config.ts
├── metadata.json
├── AGENTS.md
└── README.md
```

---

## ⚙️ Getting Started

Follow these instructions to set up and run the project locally.

### Prerequisites

Make sure you have installed:

- Node.js 22+
- Bun
- Google Gemini API Key

### 1. Clone the Repository

```bash
git clone https://github.com/Swetapanigrahy/EnterprisePilot-AI.git
```

### 2. Navigate to the Project Directory

```bash
cd EnterprisePilot-AI
```

### 3. Install Dependencies

```bash
bun install
```

### 4. Configure Environment Variables

Create a `.env` file in the root directory of the project.

Add the following environment variables:

```env
PORT=3000
GEMINI_API_KEY=your_gemini_api_key
JWT_SECRET=your_secure_random_secret
```

**Environment Variables:**

| Variable | Description |
|---|---|
| `PORT` | Backend server port |
| `GEMINI_API_KEY` | Google Gemini API authentication key |
| `JWT_SECRET` | Secret used for JWT signing and verification |

**Important:** Replace the placeholder values with your actual credentials. Never commit your `.env` file or expose API keys and secrets publicly.

### 5. Start the Development Server

```bash
bun run dev
```

### 6. Build for Production

```bash
bun run build
```

### 7. Start the Production Server

```bash
bun run start
```

Open your browser and visit:

```text
http://localhost:3000
```

---

## 🔑 Application Roles

EnterprisePilot AI supports role-based access for different enterprise users.

| Role | Responsibilities |
|---|---|
| Employee | Submit requests, access policies, manage leave and expenses |
| Manager | Review employee requests and manage approvals |
| HR Admin | Manage HR operations, policies, and administrative workflows |

---

## 🔒 Security & Reliability

- JWT-based authentication.
- Secure password hashing with bcrypt.
- Role-based authorization.
- Request validation using Zod.
- Rate limiting for AI operations.
- Human-in-the-loop approval for sensitive workflows.
- Audit logging and hash-chain verification.
- Retrieved-document prompt-injection filtering.
- Environment-based secret management.

---

## 🎯 Project Objectives

EnterprisePilot AI is designed to:

- Reduce repetitive enterprise HR operations.
- Simplify employee self-service processes.
- Improve access to organizational knowledge.
- Automate routine business workflows.
- Enable AI-assisted enterprise decision workflows.
- Maintain human oversight of sensitive operations.
- Improve operational transparency and traceability.

---

## 🚀 Future Enhancements

- Integration with production-grade databases.
- Advanced enterprise document processing.
- Expanded enterprise workflow integrations.
- Dedicated vector database infrastructure.
- Advanced multi-agent orchestration.
- Enterprise Single Sign-On (SSO).
- Enhanced monitoring and observability.
- Scalable cloud deployment.

---

## 👩‍💻 Author

**Sweta Rani Panigrahy**

Software Developer | Computer Science Engineering Graduate

- GitHub: [Swetapanigrahy](https://github.com/Swetapanigrahy)
- LinkedIn: [Sweta Panigrahy](https://www.linkedin.com/in/sweta-panigrahy/)

---

## 📄 License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for more information.

---

⭐ If you find this project useful or interesting, consider giving it a star on GitHub!

**Built with ❤️ using AI, Full-Stack Development, and Enterprise Workflow Automation.**
