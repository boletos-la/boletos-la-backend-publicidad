const express = require('express');
const router = express.Router();
const beneficioController = require('../controllers/beneficio.controller');

// Ruta para verificar y reclamar el beneficio
router.post('/verificar', beneficioController.verificarBoletoYReclamarBeneficio);

module.exports = router;
