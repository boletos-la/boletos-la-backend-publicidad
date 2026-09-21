const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const helmet = require('helmet');
const path = require('path');
const routes = require('./routes');
const apiKeyMiddleware = require('./middlewares/apiKey.middleware');

const app = express();

// Middlewares
app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" }
}));
app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key']
}));
app.use(morgan('dev'));

// Excluir rutas de upload chunked del parseo JSON (multer maneja el multipart)
app.use((req, res, next) => {
    if (req.path.startsWith('/api/videos/upload') && req.method === 'PUT') {
        return next();
    }
    express.json({ limit: '100mb' })(req, res, next);
});

app.use(apiKeyMiddleware);
app.use(express.urlencoded({ extended: true, limit: '100mb' }));

// Static files (for uploaded videos)
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Root route
app.get('/', (req, res) => {
    res.json({ 
        message: 'API Mantenedor Boletos Publicidad',
        status: 'running',
        docs: '/api-docs'
    });
});

// Routes
app.use('/api', routes);

// Swagger Documentation (Opcional según variable de entorno)
if (process.env.SWAGGER_ENABLED === 'true') {
    const swaggerUi = require('swagger-ui-express');
    const swaggerSpec = require('./config/swagger');
    
    // UI de Swagger con persistencia de autorización
    app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
        swaggerOptions: {
            persistAuthorization: true
        }
    }));
    
    // JSON de Swagger para importar en Postman
    app.get('/api-docs.json', (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.send(swaggerSpec);
    });
    
    const baseUrl = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;
    console.log(`Swagger docs available at ${baseUrl}/api-docs`);
    console.log(`Swagger JSON available at ${baseUrl}/api-docs.json`);
}

// Error handling middleware
app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({ message: err.message || 'Error interno del servidor' });
});

module.exports = app;
