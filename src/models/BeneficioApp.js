const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const BeneficioApp = sequelize.define('BeneficioApp', {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
    },
    ticket_number: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
    },
    fecha_otorgamiento: {
        type: DataTypes.DATE,
        defaultValue: DataTypes.NOW,
    }
}, {
    tableName: 'beneficio_app',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
});

module.exports = BeneficioApp;
