const analiticaService = require('../services/analitica.service');
const { BeneficioApp } = require('../models');

const verificarBoletoYReclamarBeneficio = async (req, res) => {
    try {
        const { ticket_number } = req.body;

        if (!ticket_number) {
            return res.status(400).json({
                success: false,
                message: 'Se requiere el número de boleto (ticket_number).'
            });
        }

        // 1. Verificar si el boleto ya fue reclamado en nuestra base de datos local
        const beneficioExistente = await BeneficioApp.findOne({
            where: { ticket_number }
        });

        if (beneficioExistente) {
            return res.status(400).json({
                success: false,
                message: 'Este boleto ya ha sido utilizado para obtener el beneficio de un día gratis.'
            });
        }

        // 2. Verificar el boleto en la base de datos de Analítica
        let ticketData;
        try {
            ticketData = await analiticaService.getTicket(ticket_number);
        } catch (error) {
            return res.status(500).json({
                success: false,
                message: 'Error al comunicarse con el servidor de validación.',
                error: error.message
            });
        }

        if (!ticketData) {
            return res.status(404).json({
                success: false,
                message: 'El boleto ingresado no es válido o no fue encontrado.'
            });
        }

        // 3. Registrar el beneficio en nuestra base de datos local
        await BeneficioApp.create({
            ticket_number
        });

        return res.status(200).json({
            success: true,
            message: 'Beneficio otorgado exitosamente.',
            data: {
                ticket_number: ticketData.ticket_number,
                pasajero: `${ticketData.first_name} ${ticketData.last_name}`,
                origen: ticketData.origin_title,
                destino: ticketData.destination_title
            }
        });

    } catch (error) {
        console.error('Error en verificarBoletoYReclamarBeneficio:', error);
        return res.status(500).json({
            success: false,
            message: 'Error interno del servidor.'
        });
    }
};

module.exports = {
    verificarBoletoYReclamarBeneficio
};
