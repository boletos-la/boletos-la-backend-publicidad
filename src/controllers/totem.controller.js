const { Totem, Video, ApiKey, TotemVideo, VentaBoleto } = require('../models');
const jwt = require('jsonwebtoken');
const sequelize = require('../config/database');
const { fn, col, literal, Op } = require('sequelize');

const processVideoIds = async (ids) => {
    if (!ids || ids.length === 0) return [];
    const rawIds = ids.map(item => typeof item === 'object' && item !== null ? item.id : item);
    const videos = await Video.findAll({ where: { id: rawIds } });
    
    return videos.map(v => {
        const itemIndex = ids.findIndex(item => (typeof item === 'object' && item !== null ? item.id : item) == v.id);
        const item = ids[itemIndex];
        const orden = typeof item === 'object' && item !== null ? item.orden : itemIndex + 1;
        v.TotemVideo = { orden };
        return v;
    });
};

exports.getAll = async (req, res) => {
    try {
        const totems = await Totem.findAll({
            include: [{ model: Video, as: 'videos', through: { attributes: ['orden'] } }]
        });

        // Obtener conteo de boletos vendidos y recaudación por totem
        const ventasPorTotem = await VentaBoleto.findAll({
            attributes: [
                'totem_id',
                [fn('COUNT', col('id')), 'total_transacciones'],
                [fn('SUM', fn('JSON_LENGTH', col('ticket_numbers'))), 'boletos_vendidos'],
                [fn('SUM', col('total_amount')), 'recaudacion']
            ],
            where: { status: { [Op.in]: ['success', 'SUCCESS', 'aprobada', 'APROBADA'] } },
            group: ['totem_id'],
            raw: true
        });

        // Crear mapa de conteos por totem_id
        const ventasMap = {};
        ventasPorTotem.forEach(v => {
            ventasMap[v.totem_id] = {
                total_transacciones: parseInt(v.total_transacciones) || 0,
                boletos_vendidos: parseInt(v.boletos_vendidos) || 0,
                recaudacion: parseFloat(v.recaudacion) || 0
            };
        });

        // Agregar conteo a cada totem
        const totemsConBoletos = totems.map(t => {
            const totemJSON = t.toJSON();
            const stats = ventasMap[t.id] || { total_transacciones: 0, boletos_vendidos: 0, recaudacion: 0 };
            return {
                ...totemJSON,
                total_transacciones: stats.total_transacciones,
                boletos_vendidos: stats.boletos_vendidos,
                recaudacion: stats.recaudacion
            };
        });

        // Total global
        const boletos_vendidos_global = ventasPorTotem.reduce((sum, v) => sum + (parseInt(v.boletos_vendidos) || 0), 0);
        const transacciones_global = ventasPorTotem.reduce((sum, v) => sum + (parseInt(v.total_transacciones) || 0), 0);
        const recaudacion_global = ventasPorTotem.reduce((sum, v) => sum + (parseFloat(v.recaudacion) || 0), 0);

        res.json({
            resumen_global: {
                total_transacciones: transacciones_global,
                boletos_vendidos: boletos_vendidos_global,
                recaudacion: recaudacion_global
            },
            totems: totemsConBoletos
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getById = async (req, res) => {
    try {
        const totem = await Totem.findByPk(req.params.id, {
            include: [{ model: Video, as: 'videos', through: { attributes: ['orden'] } }]
        });
        if (!totem) return res.status(404).json({ message: 'Totem no encontrado' });

        // Obtener conteo de boletos vendidos y recaudación para este totem
        const stats = await VentaBoleto.findOne({
            attributes: [
                [fn('COUNT', col('id')), 'total_transacciones'],
                [fn('SUM', fn('JSON_LENGTH', col('ticket_numbers'))), 'boletos_vendidos'],
                [fn('SUM', col('total_amount')), 'recaudacion']
            ],
            where: { totem_id: req.params.id, status: { [Op.in]: ['success', 'SUCCESS', 'aprobada', 'APROBADA'] } },
            raw: true
        });

        const totemJSON = totem.toJSON();
        res.json({
            ...totemJSON,
            total_transacciones: parseInt(stats?.total_transacciones) || 0,
            boletos_vendidos: parseInt(stats?.boletos_vendidos) || 0,
            recaudacion: parseFloat(stats?.recaudacion) || 0
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getPlaylist = async (req, res) => {
    try {
        // Si el usuario es un TOTEM, solo puede pedir su propia playlist
        if (req.user.rol === 'TOTEM' && parseInt(req.user.id) !== parseInt(req.params.id)) {
            return res.status(403).json({ message: 'No tienes permiso para acceder a la playlist de otro tótem' });
        }

        const totem = await Totem.findByPk(req.params.id, {
            include: [{ 
                model: Video, 
                as: 'videos', 
                through: { attributes: ['orden'] },
                where: { status: true },
                required: false
            }],
            order: [[ { model: Video, as: 'videos' }, TotemVideo, 'orden', 'ASC']]
        });
        
        // Si el tótem no existe, devolvemos un arreglo vacío como JSON válido
        if (!totem) {
            return res.status(200).json({ playlist: [] });
        }
        
        // Aseguramos que videos sea un arreglo, incluso si falla la relación
        const videos = totem.videos || [];
        
        // Retornamos solo la lista de videos formateada
        const playlist = videos.map(v => ({
            id: v.id,
            nombre: v.nombre,
            url: v.url,
            orden: v.TotemVideo ? v.TotemVideo.orden : 0
        }));

        res.json({
            totem_id: totem.id,
            identificador: totem.identificador,
            block_screen_saver: totem.block_screen_saver,
            modo_prueba: totem.modo_prueba,
            busqueda_inteligente: totem.busqueda_inteligente,
            mp_device_id: totem.mp_device_id,
            total_videos: playlist.length,
            playlist
        });
    } catch (error) {
        console.error("Error en getPlaylist:", error);
        // Devolvemos 200 con playlist vacía para que el frontend no colapse
        res.status(200).json({ playlist: [] });
    }
};

exports.create = async (req, res) => {
    try {
        const { id, identificador, direccion, latitud, longitud, block_screen_saver, modo_prueba, busqueda_inteligente, mp_device_id, video_ids } = req.body;

        if (!id) {
            return res.status(400).json({ message: 'El campo id es obligatorio' });
        }

        const existingTotem = await Totem.findByPk(id);
        if (existingTotem) {
            return res.status(400).json({ message: `Ya existe un tótem con el ID ${id}` });
        }

        const totem = await Totem.create({ id, identificador, direccion, latitud, longitud, block_screen_saver, modo_prueba, busqueda_inteligente, mp_device_id });

        if (video_ids && video_ids.length > 0) {
            const videosToSet = await processVideoIds(video_ids);
            await totem.setVideos(videosToSet);
        }

        const { getIO } = require('../sockets/totem.sockets');
        const io = getIO();
        if (io) {
            io.to('room:admins').emit('admin:totems_updated');
            io.to(`room:totem:${totem.id}`).emit('totem:updated');
        }

        res.status(201).json(totem);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

exports.update = async (req, res) => {
    try {
        const { identificador, direccion, latitud, longitud, block_screen_saver, modo_prueba, busqueda_inteligente, mp_device_id, video_ids } = req.body;
        const totem = await Totem.findByPk(req.params.id);
        if (!totem) return res.status(404).json({ message: 'Totem no encontrado' });

        // En PUT solemos actualizar todos los campos principales
        await totem.update({ 
            identificador: identificador || totem.identificador, 
            direccion: direccion || totem.direccion, 
            latitud: latitud !== undefined ? latitud : totem.latitud, 
            longitud: longitud !== undefined ? longitud : totem.longitud,
            block_screen_saver: block_screen_saver !== undefined ? block_screen_saver : totem.block_screen_saver,
            modo_prueba: modo_prueba !== undefined ? modo_prueba : totem.modo_prueba,
            busqueda_inteligente: busqueda_inteligente !== undefined ? busqueda_inteligente : totem.busqueda_inteligente,
            mp_device_id: mp_device_id !== undefined ? mp_device_id : totem.mp_device_id
        });

        if (video_ids) {
            const videosToSet = await processVideoIds(video_ids);
            await totem.setVideos(videosToSet);
        }

        const { getIO } = require('../sockets/totem.sockets');
        const io = getIO();
        if (io) {
            io.to('room:admins').emit('admin:totems_updated');
            io.to(`room:totem:${totem.id}`).emit('totem:updated');
        }

        res.json(totem);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

exports.patch = async (req, res) => {
    try {
        const totem = await Totem.findByPk(req.params.id);
        if (!totem) return res.status(404).json({ message: 'Totem no encontrado' });

        // PATCH solo actualiza los campos presentes en req.body
        await totem.update(req.body);

        if (req.body.video_ids) {
            const videosToSet = await processVideoIds(req.body.video_ids);
            await totem.setVideos(videosToSet);
        }

        const { getIO } = require('../sockets/totem.sockets');
        const io = getIO();
        if (io) {
            io.to('room:admins').emit('admin:totems_updated');
            io.to(`room:totem:${totem.id}`).emit('totem:updated');
        }

        res.json(totem);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

exports.updateCoordinates = async (req, res) => {
    try {
        const { latitud, longitud } = req.body;
        const totem = await Totem.findByPk(req.params.id);
        if (!totem) return res.status(404).json({ message: 'Totem no encontrado' });

        await totem.update({ latitud, longitud });

        res.json({
            message: 'Coordenadas actualizadas correctamente',
            totem: {
                id: totem.id,
                latitud: totem.latitud,
                longitud: totem.longitud
            }
        });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

exports.delete = async (req, res) => {
    try {
        const totem = await Totem.findByPk(req.params.id);
        if (!totem) return res.status(404).json({ message: 'Totem no encontrado' });
        await totem.destroy();

        const { getIO } = require('../sockets/totem.sockets');
        const io = getIO();
        if (io) {
            io.to('room:admins').emit('admin:totems_updated');
            io.to(`room:totem:${totem.id}`).emit('totem:updated');
        }

        res.json({ message: 'Totem eliminado (soft delete)' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.bulkUpdateBusquedaInteligente = async (req, res) => {
    try {
        const { status } = req.body;
        
        if (status === undefined) {
            return res.status(400).json({ message: 'El campo status es obligatorio' });
        }

        // Actualizamos todos los totems (incluso los no online)
        await Totem.update({ busqueda_inteligente: status }, { where: {} });

        const { getIO } = require('../sockets/totem.sockets');
        const io = getIO();
        if (io) {
            io.to('room:admins').emit('admin:totems_updated');
            // Notificamos a todos los tótems a través de un broadcast general,
            // O podemos emitir a todas las salas de totems individuales si lo manejamos
            // usando un broadcast. 
            io.emit('totem:busqueda_inteligente_updated', { status });
        }

        res.json({ message: `Búsqueda inteligente actualizada para todos los tótems a ${status}` });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.addVideos = async (req, res) => {
    try {
        const { id } = req.params;
        const { video_ids } = req.body;

        if (!video_ids || !Array.isArray(video_ids) || video_ids.length === 0) {
            return res.status(400).json({ message: 'Se requiere un arreglo video_ids no vacío' });
        }

        const totem = await Totem.findByPk(id);
        if (!totem) return res.status(404).json({ message: 'Totem no encontrado' });

        // Obtener el orden máximo actual
        const lastVideo = await TotemVideo.findOne({
            where: { totem_id: id },
            order: [['orden', 'DESC']]
        });

        let nextOrder = lastVideo ? lastVideo.orden + 1 : 1;

        // Agregar videos uno por uno para asignar el orden
        const results = [];
        for (const videoId of video_ids) {
            // Verificar si ya existe para evitar duplicados en la asociación
            const exists = await TotemVideo.findOne({ where: { totem_id: id, video_id: videoId } });
            if (!exists) {
                const tv = await TotemVideo.create({
                    totem_id: id,
                    video_id: videoId,
                    orden: nextOrder++
                });
                results.push(tv);
            }
        }

        const { getIO } = require('../sockets/totem.sockets');
        const io = getIO();
        if (io) {
            io.to('room:admins').emit('admin:totems_updated');
            io.to(`room:totem:${id}`).emit('totem:updated');
        }

        res.status(201).json({
            message: `${results.length} videos agregados correctamente`,
            added: results
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.removeVideo = async (req, res) => {
    try {
        const { id, videoId } = req.params;

        const deleted = await TotemVideo.destroy({
            where: {
                totem_id: id,
                video_id: videoId
            }
        });

        if (deleted === 0) {
            return res.status(404).json({ message: 'Asociación no encontrada' });
        }

        const { getIO } = require('../sockets/totem.sockets');
        const io = getIO();
        if (io) {
            io.to('room:admins').emit('admin:totems_updated');
            io.to(`room:totem:${id}`).emit('totem:updated');
        }

        res.json({ message: 'Video removido del tótem correctamente' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.loginTotem = async (req, res) => {
    try {
        const { id, apiKey } = req.body;
        
        if (!id || !apiKey) {
            return res.status(400).json({ message: 'Se requiere id y apiKey en el cuerpo de la petición' });
        }

        // Buscamos el totem
        const totem = await Totem.findByPk(id);
        if (!totem) {
            return res.status(404).json({ message: 'Totem no encontrado' });
        }

        // Si el tótem ya estaba online (ej: por un corte de luz), permitimos el login igual
        // ya que las credenciales de la API Key son válidas y provienen del mismo equipo.
        // Se actualizará is_online y last_ping abajo.

        // Validamos que el API Key exista, sea de tipo TOTEM y esté asociada a este totem
        const keyRecord = await ApiKey.findOne({ 
            where: { 
                key: apiKey, 
                totem_id: id,
                status: true,
                tipo: 'TOTEM'
            } 
        });

        if (!keyRecord) {
            return res.status(403).json({ 
                message: 'Credenciales de tótem inválidas o llave inactiva' 
            });
        }

        // Generamos un JWT de larga duración para el tótem (ej: 1 año)
        const token = jwt.sign(
            { 
                id: totem.id, 
                identificador: totem.identificador, 
                tipo: 'TOTEM',
                rol: 'TOTEM' // Añadimos rol por compatibilidad con middlewares existentes
            },
            process.env.JWT_SECRET,
            { expiresIn: '365d' }
        );

        // Actualizar estado de conexión y last_ping
        await totem.update({
            is_online: true,
            ultimo_login: new Date(),
            last_ping: new Date()
        });

        res.json({
            message: 'Login de tótem exitoso',
            token,
            totem: {
                id: totem.id,
                identificador: totem.identificador,
                direccion: totem.direccion,
                mp_device_id: totem.mp_device_id
            }
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.logoutTotem = async (req, res) => {
    try {
        // Obtenemos el ID del totem directamente del token (authMiddleware)
        const id = req.user?.id;
        
        if (!id) {
            return res.status(401).json({ message: 'No autenticado o token inválido' });
        }

        const totem = await Totem.findByPk(id);
        
        if (!totem) {
            return res.status(404).json({ message: 'Totem no encontrado' });
        }

        await totem.update({ is_online: false, last_ping: new Date() });

        res.json({ message: 'Totem desconectado exitosamente' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.forceLogoutTotem = async (req, res) => {
    try {
        const { id } = req.params;
        const totem = await Totem.findByPk(id);
        
        if (!totem) {
            return res.status(404).json({ message: 'Totem no encontrado' });
        }

        // Forzamos offline y reseteamos el last_ping para que el monitor y panel lo vean offline
        await totem.update({ is_online: false, last_ping: null });

        res.json({ message: 'Totem desvinculado exitosamente por administrador' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.pingTotem = async (req, res) => {
    try {
        const id = req.user?.id;
        if (!id) {
            return res.status(401).json({ message: 'No autenticado o token inválido' });
        }

        const totem = await Totem.findByPk(id);
        if (!totem) {
            return res.status(404).json({ message: 'Totem no encontrado' });
        }

        // Actualizamos el last_ping y aseguramos que esté online
        await totem.update({ 
            is_online: true,
            last_ping: new Date() 
        });

        res.json({ message: 'Ping recibido', last_ping: totem.last_ping });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};
