
# 🚀 EnterprisePilot AI
### Agentic Enterprise Operations & Workflow Automation Platform

EnterprisePilot AI is an AI-powered enterprise platform that simplifies HR operations, automates employee workflows, and provides intelligent access to organizational knowledge using conversational AI.

Built with React, TypeScript, Node.js, Express.js, and Google Gemini, it integrates RAG, workflow automation, role-based access control, human-in-the-loop approvals, and audit logging.

## ✨ Key Features

- **AI Enterprise Assistant:** Conversational AI powered by Google Gemini.
- **RAG Knowledge Base:** Document processing, semantic embeddings, and hybrid retrieval.
- **Workflow Automation:** AI-driven HR workflows and business rule validation.
- **Leave Management:** Leave requests, balance tracking, and eligibility validation.
- **Human-in-the-Loop:** Manager approvals and controlled workflow execution.
- **Expense Management:** Employee expense claim management.
- **Authentication:** JWT, bcrypt, and role-based access control.
- **Analytics Dashboard:** Workflow metrics and approval tracking.
- **Audit Logging:** SHA-256 hash-chained audit records.

## 🛠️ Tech Stack

| Category | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| Styling | Tailwind CSS |
| Backend | Node.js, Express.js |
| AI | Google Gemini API |
| RAG | Gemini Embeddings, Hybrid Retrieval, MMR |
| Authentication | JWT, bcryptjs |
| Validation | Zod |
| Visualization | Recharts |
| File Processing | Multer |
| Package Manager | npm |

## 🏗️ Architecture

```text
React + TypeScript (Frontend)
          |
          v
    Express Backend
          |
    +-----+------+
    |     |      |
    v     v      v
 Gemini  RAG   HR Workflows
    |     |      |
    +-----+------+
          |
          v
   Data Persistence
```

## ⚙️ Local Setup

**1. Clone the repository**

```bash
git clone https://github.com/Swetapanigrahy/EnterprisePilot-AI.git
cd EnterprisePilot-AI
```

**2. Install dependencies**

```bash
npm install
```

**3. Configure environment variables**

Create a `.env` file:

```env
PORT=3000
GEMINI_API_KEY=your_gemini_api_key
JWT_SECRET=your_secure_random_secret
```

**4. Run the application**

```bash
npm run dev
```

**5. Build the application**

```bash
npm run build
```

## ☁️ Deployment on Render

The application is deployed using Render Web Services.

| Setting | Value |
|---|---|
| Runtime | Node |
| Region | Singapore |
| Branch | main |
| Build Command | `npm install --include=dev && npm run build` |
| Start Command | `npm start` |
| Instance Type | Free (testing) |

**Environment Variables:**

- `NODE_VERSION=22`
- `NODE_ENV=production`
- `GEMINI_API_KEY`
- `JWT_SECRET`

Add the required environment variables in your Render dashboard.

## 🔐 User Roles

- **Employee:** Manage leave requests, expenses, and policies.
- **Manager:** Review and approve employee requests.
- **HR Admin:** Manage enterprise HR operations.

## 🚀 Future Enhancements

- Production-grade database integration.
- Advanced AI agent orchestration.
- Enterprise SSO integration.
- Enhanced monitoring and cloud scalability.

## 👩‍💻 Author

**Sweta Rani Panigrahy**

Software Developer | Computer Science Engineering Graduate

- GitHub: [Swetapanigrahy](https://github.com/Swetapanigrahy)
- LinkedIn: [Sweta Panigrahy](https://www.linkedin.com/in/sweta-panigrahy/)

---

⭐ If you like this project, consider giving it a star!

**Built with ❤️ using AI and Full-Stack Development.**
