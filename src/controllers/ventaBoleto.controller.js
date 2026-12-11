const { VentaBoleto, Totem, BeneficioApp } = require('../models');
const { Op } = require('sequelize');
const analiticaService = require('../services/analitica.service');

exports.registrarVenta = async (req, res) => {
    try {
        const { payload_request, payload_response } = req.body;

        if (!payload_request || !payload_response) {
            return res.status(400).json({ message: 'Se requiere payload_request y payload_response' });
        }

        // Determinar el totem_id
        let totem_id = req.user.rol === 'TOTEM' ? req.user.id : req.body.totem_id;

        if (!totem_id) {
            return res.status(400).json({ message: 'Se requiere totem_id' });
        }

        // Extraer información útil para facilitar la auditoría directa
        const ticket_numbers = payload_response.data?.ticketNumbers || [];
        const total_amount = payload_request.totalAmount || 0;
        const status = payload_response.status || (payload_response.success ? 'success' : 'error');
        const operation = payload_response.operation || 'sell';
        const provider = payload_response.provider || 'unknown';
        const tipo_pos = req.body.tipo_pos || payload_request.tipo_pos || 'pos'; // Por defecto 'pos', lee de la raiz o del payload
        const timestamp_operacion = payload_response.meta?.timestamp || new Date();
        const metodo_pago = req.body.metodo_pago || payload_request.metodo_pago || 'efectivo';
        const boleto_beneficio = req.body.boleto_beneficio || payload_request.boleto_beneficio || null;

        if (metodo_pago === 'beneficio') {
            if (!boleto_beneficio) {
                return res.status(400).json({ message: 'Se requiere boleto_beneficio cuando el método de pago es beneficio' });
            }

            // Verificar si ya se usó localmente
            const beneficioExistente = await BeneficioApp.findOne({ where: { ticket_number: boleto_beneficio } });
            if (beneficioExistente) {
                return res.status(400).json({ message: 'Este boleto ya ha sido utilizado para obtener el beneficio de un día gratis.' });
            }

            // Verificar en la API de analítica
            try {
                const ticketData = await analiticaService.getTicket(boleto_beneficio);
                if (!ticketData) {
                    return res.status(404).json({ message: 'El boleto ingresado no es válido o no fue encontrado en Analítica.' });
                }
            } catch (error) {
                 return res.status(500).json({ message: 'Error al comunicarse con el servidor de validación.', error: error.message });
            }
            
            // Si todo está bien, registramos el uso en BeneficioApp
            await BeneficioApp.create({ ticket_number: boleto_beneficio });
        }


        const venta = await VentaBoleto.create({
            totem_id,
            payload_request,
            payload_response,
            ticket_numbers,
            total_amount,
            status,
            operation,
            provider,
            tipo_pos,
            metodo_pago,
            boleto_beneficio,
            timestamp_operacion
        });
        const { getIO } = require('../sockets/totem.sockets');
        const io = getIO();
        if (io) {
            io.to('room:admins').emit('admin:ventas_updated');
        }

        // Escribir en Analítica (ticket_events) solo cuando la venta fue exitosa
        if (status === 'success') {
            analiticaService.registrarTicketEvents({
                payload_request,
                payload_response,
                totem_id,
                tipo_pos,
                metodo_pago,
            }).catch(err => {
                console.warn('[Analítica] No se pudo insertar en ticket_events:', err.message);
            });
        }

        res.status(201).json({
            message: 'Venta registrada exitosamente',
            venta_id: venta.id
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getAuditoria = async (req, res) => {
    try {
        const { totem_id, fecha_inicio, fecha_fin } = req.query;
        const where = {};

        if (totem_id) {
            const ids = totem_id.split(',').map(id => id.trim()).filter(Boolean);
            if (ids.length > 1) {
                where.totem_id = { [Op.in]: ids };
            } else if (ids.length === 1) {
                where.totem_id = ids[0];
            }
        }

        if (fecha_inicio && fecha_fin) {
            where.timestamp_operacion = {
                [Op.between]: [fecha_inicio, fecha_fin]
            };
        } else if (fecha_inicio) {
            where.timestamp_operacion = {
                [Op.gte]: fecha_inicio
            };
        } else if (fecha_fin) {
            where.timestamp_operacion = {
                [Op.lte]: fecha_fin
            };
        }

        const ventas = await VentaBoleto.findAll({
            where,
            include: [{
                model: Totem,
                as: 'totem',
                attributes: ['identificador', 'direccion']
            }],
            order: [['timestamp_operacion', 'DESC']]
        });

        // Calcular totales básicos para el reporte (solo ventas reales exitosas, excluyendo simulaciones)
        const total_ventas = ventas.length;
        const ventasExitosas = ventas.filter(v => v.status === 'success' || v.status === 'aprobada' || v.status === 'APROBADA' || v.status === 'SUCCESS');
        const exitosas = ventasExitosas.length;
        const simulaciones = ventas.filter(v => v.status === 'simulation').length;
        const monto_total = ventasExitosas.reduce((sum, v) => sum + parseFloat(v.total_amount), 0);
        const fallidas = total_ventas - exitosas - simulaciones;

        const ventas_vpos = ventasExitosas.filter(v => (v.tipo_pos || '').toLowerCase() === 'vpos').length;
        const ventas_pos = exitosas - ventas_vpos;
        const monto_vpos = ventasExitosas.filter(v => (v.tipo_pos || '').toLowerCase() === 'vpos').reduce((sum, v) => sum + parseFloat(v.total_amount), 0);
        const monto_pos = monto_total - monto_vpos;

        res.json({
            summary: {
                total_ventas,
                monto_total,
                exitosas,
                fallidas,
                simulaciones,
                ventas_vpos,
                ventas_pos,
                monto_vpos,
                monto_pos
            },
            ventas
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};
