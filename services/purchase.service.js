import path from 'path';
import fs from 'fs';
import { Op } from 'sequelize';
import sequelize from '../config/database.js';
import { GoldPurchase, PurchaseDocument } from '../models/index.js';
import { getLatestGoldRatesMap } from './goldRate.service.js';
import { calculatePurchaseDetails, calculatePortfolioSummary } from '../utils/calculations.js';
import { storePurchaseDocument, removePurchaseFilesFromDisk } from './document.service.js';
import { checkUserEntitlement, incrementFreeEntryUsage } from './entitlement.service.js';

export const getAllPurchasesWithMetrics = async (userId, locationParam = {}, filters = {}) => {
  if (!userId) {
    throw new Error('User ID is required.');
  }

  const currentRates = await getLatestGoldRatesMap(locationParam);

  const whereClause = { user_id: userId };

  // Asset Type Filter ('GOLD' | 'SILVER')
  if (filters.assetType && filters.assetType.toUpperCase() !== 'ALL') {
    whereClause.asset_type = filters.assetType.toUpperCase();
  }

  // Purity Filter
  if (filters.purity && filters.purity.toUpperCase() !== 'ALL') {
    whereClause.gold_purity = filters.purity.toUpperCase();
  }

  // Search keyword in item name
  if (filters.search && typeof filters.search === 'string' && filters.search.trim()) {
    whereClause.gold_name = {
      [Op.like]: `%${filters.search.trim()}%`,
    };
  }

  const rawPurchases = await GoldPurchase.findAll({
    where: whereClause,
    include: [
      {
        model: PurchaseDocument,
        as: 'documents',
      },
    ],
    order: [['purchase_date', 'DESC'], ['id', 'DESC']],
  });

  const purchases = rawPurchases.map((p) => {
    const raw = p.toJSON();
    return calculatePurchaseDetails(raw, currentRates);
  });

  // Calculate full portfolio summary (also fetch all purchases if filtered so summary is global if needed, or summary of current filtered set)
  let allPurchasesForSummary = purchases;
  if (filters.assetType && filters.assetType.toUpperCase() !== 'ALL') {
    const allRaw = await GoldPurchase.findAll({
      where: { user_id: userId },
      include: [{ model: PurchaseDocument, as: 'documents' }],
    });
    allPurchasesForSummary = allRaw.map((p) => calculatePurchaseDetails(p.toJSON(), currentRates));
  }

  const summary = calculatePortfolioSummary(allPurchasesForSummary);

  return {
    summary,
    purchases,
    gold_rates: currentRates,
    reference_location: currentRates.location,
    source: currentRates.source,
    disclaimer: currentRates.disclaimer,
  };
};

export const getPurchaseById = async (userId, id, locationParam = {}) => {
  if (!userId || !id) {
    return null;
  }

  const currentRates = await getLatestGoldRatesMap(locationParam);
  const purchase = await GoldPurchase.findOne({
    where: {
      id,
      user_id: userId,
    },
    include: [
      {
        model: PurchaseDocument,
        as: 'documents',
      },
    ],
  });

  if (!purchase) {
    return null;
  }

  return calculatePurchaseDetails(purchase.toJSON(), currentRates);
};

export const createPurchase = async (userId, purchaseData, files = {}) => {
  if (!userId) {
    const err = new Error('Authentication required.');
    err.statusCode = 401;
    throw err;
  }

  const rawAssetType = (purchaseData.assetType ?? purchaseData.asset_type ?? 'GOLD').toString().trim().toUpperCase();
  const assetType = rawAssetType === 'SILVER' ? 'SILVER' : 'GOLD';

  const rawName = purchaseData.itemName ?? purchaseData.item_name ?? purchaseData.goldName ?? purchaseData.gold_name;
  const rawPurity = purchaseData.purity ?? purchaseData.goldPurity ?? purchaseData.gold_purity;
  const rawWeight = purchaseData.weight;
  const rawDate = purchaseData.purchaseDate ?? purchaseData.purchase_date;
  const rawRate = purchaseData.purchaseRate ?? purchaseData.purchase_rate;

  // A. Item Name Validation
  const assetLabel = assetType === 'SILVER' ? 'Silver' : 'Gold';
  if (!rawName || typeof rawName !== 'string' || !rawName.trim()) {
    const err = new Error(`Please enter the ${assetLabel.toLowerCase()} item name.`);
    err.statusCode = 400;
    throw err;
  }

  const trimmedName = rawName.trim();
  if (trimmedName.length < 2) {
    const err = new Error(`${assetLabel} item name must be at least 2 characters.`);
    err.statusCode = 400;
    throw err;
  }
  if (trimmedName.length > 100) {
    const err = new Error(`${assetLabel} item name cannot exceed 100 characters.`);
    err.statusCode = 400;
    throw err;
  }

  // B. Purity Validation
  let cleanPurity = (rawPurity || '').toString().trim().toUpperCase();
  // Strip superfluous words like 'SILVER' or 'GOLD' if passed
  cleanPurity = cleanPurity.replace(/SILVER|GOLD/gi, '').trim();

  if (assetType === 'GOLD') {
    if (!cleanPurity) cleanPurity = '22K';
    const validGoldPurities = ['24K', '22K', '18K'];
    if (!validGoldPurities.includes(cleanPurity)) {
      const err = new Error('Invalid Gold purity standard. Must be 24K, 22K, or 18K.');
      err.statusCode = 400;
      throw err;
    }
  } else if (assetType === 'SILVER') {
    if (!cleanPurity) cleanPurity = '999';
    const validSilverPurities = ['999', '925', '916', '900'];
    if (!validSilverPurities.includes(cleanPurity)) {
      const err = new Error('Invalid Silver purity standard. Must be 999, 925, 916, or 900.');
      err.statusCode = 400;
      throw err;
    }
  }

  // C. Weight Validation
  if (rawWeight === undefined || rawWeight === null || rawWeight === '') {
    const err = new Error(`Please enter the ${assetLabel.toLowerCase()} weight.`);
    err.statusCode = 400;
    throw err;
  }

  const parsedWeight = typeof rawWeight === 'number' ? rawWeight : parseFloat(rawWeight);
  if (isNaN(parsedWeight) || (typeof rawWeight === 'string' && isNaN(Number(rawWeight)))) {
    const err = new Error('Please enter a valid weight in grams.');
    err.statusCode = 400;
    throw err;
  }

  if (parsedWeight <= 0) {
    const err = new Error('Weight must be greater than 0.');
    err.statusCode = 400;
    throw err;
  }

  if (parsedWeight > 500000) {
    const err = new Error('Weight cannot exceed 500,000 grams.');
    err.statusCode = 400;
    throw err;
  }

  // Max 3 decimal places for weight
  const weightStr = rawWeight.toString();
  if (weightStr.includes('.')) {
    const decimals = weightStr.split('.')[1] || '';
    if (decimals.length > 3) {
      const err = new Error('Weight can have up to 3 decimal places.');
      err.statusCode = 400;
      throw err;
    }
  }

  // D. Purchase Date Validation
  if (!rawDate) {
    const err = new Error('Please select the acquisition date.');
    err.statusCode = 400;
    throw err;
  }

  const dateStr = typeof rawDate === 'string' && rawDate.includes('T')
    ? rawDate.split('T')[0]
    : rawDate.toString().trim();

  let normalizedDate = dateStr;
  if (/^\d{2}-\d{2}-\d{4}$/.test(dateStr)) {
    const [d, m, y] = dateStr.split('-');
    normalizedDate = `${y}-${m}-${d}`;
  }

  const inputDate = new Date(normalizedDate);
  if (isNaN(inputDate.getTime())) {
    const err = new Error('Please select a valid acquisition date.');
    err.statusCode = 400;
    throw err;
  }

  const today = new Date();
  today.setHours(23, 59, 59, 999);
  if (inputDate > today) {
    const err = new Error('Acquisition date cannot be in the future.');
    err.statusCode = 400;
    throw err;
  }

  // E. Purchase Rate Validation
  if (rawRate === undefined || rawRate === null || rawRate === '') {
    const err = new Error(`Please enter the purchase rate per gram.`);
    err.statusCode = 400;
    throw err;
  }

  const parsedRate = typeof rawRate === 'number' ? rawRate : parseFloat(rawRate);
  if (isNaN(parsedRate) || (typeof rawRate === 'string' && isNaN(Number(rawRate)))) {
    const err = new Error('Please enter a valid purchase rate.');
    err.statusCode = 400;
    throw err;
  }

  if (parsedRate <= 0) {
    const err = new Error('Purchase rate must be greater than 0.');
    err.statusCode = 400;
    throw err;
  }

  if (parsedRate > 10000000) {
    const err = new Error('Purchase rate cannot exceed ₹1,00,00,000 per gram.');
    err.statusCode = 400;
    throw err;
  }

  const rateStr = rawRate.toString();
  if (rateStr.includes('.')) {
    const decimals = rateStr.split('.')[1] || '';
    if (decimals.length > 2) {
      const err = new Error('Purchase rate can have up to 2 decimal places.');
      err.statusCode = 400;
      throw err;
    }
  }

  const calculatedPurchaseValue = Number((parsedWeight * parsedRate).toFixed(2));

  // ENTITLEMENT CHECK
  const entitlement = await checkUserEntitlement(userId);
  if (!entitlement.canCreate) {
    const err = new Error('PAYMENT_REQUIRED');
    err.statusCode = 402;
    err.code = 'FREE_LIMIT_REACHED';
    throw err;
  }

  // Execute database creation within a Transaction
  const transaction = await sequelize.transaction();

  let createdPurchaseId = null;

  try {
    const newRecord = await GoldPurchase.create(
      {
        user_id: userId,
        asset_type: assetType,
        gold_name: trimmedName,
        gold_purity: cleanPurity,
        weight: parsedWeight,
        purchase_date: normalizedDate,
        purchase_rate: parsedRate,
      },
      { transaction }
    );

    createdPurchaseId = newRecord.id;

    // Increment free entry usage
    await incrementFreeEntryUsage(userId, transaction);

    const savedDocuments = {};

    // 1. Process Invoice if uploaded
    const invoiceFile = files.invoice?.[0] || files.invoice_image?.[0];
    if (invoiceFile) {
      const invoiceDoc = await storePurchaseDocument(
        userId,
        newRecord.id,
        invoiceFile,
        'INVOICE',
        transaction
      );
      savedDocuments.invoice = {
        id: invoiceDoc.id,
        originalName: invoiceDoc.original_name,
      };
    }

    // 2. Process Jewellery Photo if uploaded
    const jewelFile = files.jewelleryPhoto?.[0] || files.jewellery_image?.[0];
    if (jewelFile) {
      const jewelDoc = await storePurchaseDocument(
        userId,
        newRecord.id,
        jewelFile,
        'JEWELLERY_PHOTO',
        transaction
      );
      savedDocuments.jewelleryPhoto = {
        id: jewelDoc.id,
        originalName: jewelDoc.original_name,
      };
    }

    await transaction.commit();

    return {
      id: newRecord.id,
      assetType: newRecord.asset_type,
      goldName: newRecord.gold_name,
      itemName: newRecord.gold_name,
      goldPurity: newRecord.gold_purity,
      purity: newRecord.gold_purity,
      weight: newRecord.weight,
      purchaseDate: newRecord.purchase_date,
      purchaseRate: newRecord.purchase_rate,
      purchaseValue: calculatedPurchaseValue,
      documents: savedDocuments,
    };
  } catch (error) {
    await transaction.rollback();

    // Clean up any files that may have been moved
    if (createdPurchaseId) {
      removePurchaseFilesFromDisk(userId, createdPurchaseId);
    }

    // Clean up temporary staged files
    if (files) {
      Object.values(files).flat().forEach((f) => {
        if (f?.path && fs.existsSync(f.path)) {
          try {
            fs.unlinkSync(f.path);
          } catch (e) {}
        }
      });
    }

    throw error;
  }
};

export const deletePurchaseById = async (userId, id) => {
  const purchase = await GoldPurchase.findOne({
    where: {
      id,
      user_id: userId,
    },
  });

  if (!purchase) {
    return false;
  }

  // Remove files from disk first
  removePurchaseFilesFromDisk(userId, id);

  // Delete purchase from DB
  await purchase.destroy();
  return true;
};

export default {
  getAllPurchasesWithMetrics,
  getPurchaseById,
  createPurchase,
  deletePurchaseById,
};
