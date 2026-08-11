const { Devolucion, Totem, Usuario } = require('../models');
const { sendDevolucionNotificationEmail } = require('../services/email.service');

// Registrar una devolución (desde Totem o Web)
exports.create = async (req, res) => {
    try {
        const { ticket_number, monto, origen, pais, motivo, totem_id, datos_pasajero, datos_boleto, datos_bancarios } = req.body;

        if (!ticket_number || monto === undefined) {
            return res.status(400).json({ message: 'Se requieren ticket_number y monto' });
        }

        // Verificar si ya existe una solicitud para este boleto
        const existente = await Devolucion.findOne({
            where: { ticket_number }
        });

        if (existente) {
            return res.status(400).json({
                message: `Ya existe una solicitud de devolución registrada para el ticket N° ${ticket_number}. (Estado actual: ${existente.estado})`,
                devolucion_existente: existente
            });
        }

        const nuevaDevolucion = await Devolucion.create({
            ticket_number,
            monto,
            origen: origen || 'WEB',
            pais: pais || 'CL', // Por defecto CL, pero el front debe enviarlo (PY, PE, etc.)
            motivo,
            datos_pasajero: datos_pasajero || null,
            datos_boleto: datos_boleto || null,
            datos_bancarios: datos_bancarios || null,
            totem_id: totem_id || (req.user && req.user.rol === 'TOTEM' ? req.user.id : null),
            estado: 'PENDIENTE'
        });

        // Emitir evento por WebSockets para actualizar el dashboard en tiempo real
        const io = req.app.get('io');
        if (io) {
            io.emit('nueva_devolucion', nuevaDevolucion);
        }

        res.status(201).json({
            message: 'Devolución registrada exitosamente',
            devolucion: nuevaDevolucion
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Obtener todas las devoluciones con soporte opcional de paginación y filtros (Para panel de FINANZAS / ADMIN)
exports.getAll = async (req, res) => {
    try {
        const { search, estado, pais } = req.query;
        const page = parseInt(req.query.page) || 1;
        const limit = req.query.limit ? parseInt(req.query.limit) : null;
        const offset = limit ? (page - 1) * limit : null;

        const where = {};
        const { Op } = require('sequelize');

        if (estado) {
            where.estado = estado;
        }

        if (pais) {
            where.pais = pais;
        }

        if (search && search.trim()) {
            const searchPattern = `%${search.trim()}%`;
            where[Op.or] = [
                { ticket_number: { [Op.like]: searchPattern } },
                { motivo: { [Op.like]: searchPattern } },
                sequelize.where(sequelize.cast(sequelize.col('datos_pasajero'), 'char'), { [Op.like]: searchPattern }),
                sequelize.where(sequelize.cast(sequelize.col('datos_bancarios'), 'char'), { [Op.like]: searchPattern })
            ];
        }

        const options = {
            where,
            include: [
                { model: Totem, as: 'totem', attributes: ['identificador', 'direccion'] },
                { model: Usuario, as: 'gestor', attributes: ['nombre', 'email'] }
            ],
            order: [['createdAt', 'DESC']],
            distinct: true
        };

        if (limit) {
            options.limit = limit;
            options.offset = offset;
        }

        const { count, rows } = await Devolucion.findAndCountAll(options);

        // Si se especificaron parámetros de paginación o filtros, devolver con metadata estructurada
        if (req.query.page || req.query.limit || req.query.paginate === 'true' || search || estado || pais) {
            return res.json({
                total: count,
                page,
                limit: limit || count,
                totalPages: limit ? Math.ceil(count / limit) : 1,
                devoluciones: rows
            });
        }

        res.json(rows);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Actualizar estado de una devolución (solo FINANZAS / ADMIN)
exports.updateStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { estado, porcentaje_devolucion, resolucion_descripcion } = req.body;

        if (!['PENDIENTE', 'APROBADA', 'RECHAZADA'].includes(estado)) {
            return res.status(400).json({ message: 'Estado inválido' });
        }

        const devolucion = await Devolucion.findByPk(id);
        if (!devolucion) {
            return res.status(404).json({ message: 'Devolución no encontrada' });
        }

        devolucion.estado = estado;
        if (porcentaje_devolucion !== undefined) devolucion.porcentaje_devolucion = porcentaje_devolucion;
        if (resolucion_descripcion !== undefined) devolucion.resolucion_descripcion = resolucion_descripcion;
        
        devolucion.usuario_id = req.user.id; // Registrar quién tomó la decisión (usuario de Finanzas)
        await devolucion.save();

        // Recargar la instancia con las asociaciones para que el frontend reciba el gestor
        const devolucionActualizada = await Devolucion.findByPk(id, {
            include: [
                { model: Totem, as: 'totem', attributes: ['identificador', 'direccion'] },
                { model: Usuario, as: 'gestor', attributes: ['nombre', 'email'] }
            ]
        });

        // Emitir actualización por WebSockets
        const io = req.app.get('io');
        if (io) {
            io.emit('devolucion_actualizada', devolucionActualizada);
        }

        // Enviar notificación por correo electrónico vía SendGrid al usuario
        const targetEmail = devolucionActualizada.datos_pasajero?.email;
        if (targetEmail) {
            sendDevolucionNotificationEmail({
                toEmail: targetEmail,
                pasajeroNombre: devolucionActualizada.datos_pasajero?.nombre,
                ticketNumber: devolucionActualizada.ticket_number,
                estado: devolucionActualizada.estado,
                montoOriginal: devolucionActualizada.monto,
                porcentajeDevolucion: devolucionActualizada.porcentaje_devolucion,
                resolucionDescripcion: devolucionActualizada.resolucion_descripcion,
                datosBancarios: devolucionActualizada.datos_bancarios,
                datosBoleto: devolucionActualizada.datos_boleto
            }).catch(err => console.error('[Email Dispatch Error]', err));
        }

        res.json({ message: 'Resolución guardada correctamente', devolucion: devolucionActualizada });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};
