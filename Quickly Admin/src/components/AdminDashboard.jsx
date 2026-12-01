import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { db, supabase } from '../services/db';
import { Plus, Edit2, Trash2, X, Upload, ArrowLeft, Filter, Check, Printer, Moon, Sun, Eye, EyeOff, Phone, MapPin, UserCheck, Bike, Scan, Barcode, Camera, Calculator, IndianRupee, AlertTriangle } from 'lucide-react';
import BarcodeScanModal from './BarcodeScanModal';
import { useToast } from '../context/ToastContext';
import { calculateOrderCommission } from '../utils/commissions';
import './AdminDashboard.css';

const AdminDashboard = ({ initialTab }) => {
  const [data, setData] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  const { showToast } = useToast();

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [formData, setFormData] = useState({});
  const [imageFile, setImageFile] = useState(null);
  const [imageFiles, setImageFiles] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileInputRef = useRef(null);
  const [isBarcodeScannerOpen, setIsBarcodeScannerOpen] = useState(false);
  
  // Commissions & Payouts State
  const [commissionsMap, setCommissionsMap] = useState({});
  const [productsMap, setProductsMap] = useState(new Map());
  const [brandingConfig, setBrandingConfig] = useState({});
  const [calculatingCommissionId, setCalculatingCommissionId] = useState(null);
  const [isBulkCalculating, setIsBulkCalculating] = useState(false);

  // Specific view modals
  const [viewUser, setViewUser] = useState(null);
  
  // Selector modal for Showcase/Bestsellers
  const [showSelectorModal, setShowSelectorModal] = useState(false);
  const [allProductsList, setAllProductsList] = useState([]);
  const [showSelectedGridOnly, setShowSelectedGridOnly] = useState(false);
  const [selectedBestsellerCategory, setSelectedBestsellerCategory] = useState(null);

  // Manual Rider Re-assignment State
  const [reassignModalOrder, setReassignModalOrder] = useState(null);
  const [activeRidersList, setActiveRidersList] = useState([]);
  const [isAssigningRider, setIsAssigningRider] = useState(false);

  // Manual Shopkeeper Re-assignment State
  const [reassignShopkeeperModalOrder, setReassignShopkeeperModalOrder] = useState(null);
  const [activeShopkeepersList, setActiveShopkeepersList] = useState([]);
  const [isAssigningShopkeeper, setIsAssigningShopkeeper] = useState(false);
  const [shopkeeperDropdownOpen, setShopkeeperDropdownOpen] = useState(false);

  const openReassignModal = async (order) => {
    setReassignModalOrder(order);
    try {
      const { data: riders } = await supabase
        .from('access_codes')
        .select('*')
        .eq('role', 'rider');
      setActiveRidersList(riders || []);
    } catch (e) {
      console.error('Error fetching riders:', e);
    }
  };

  const openReassignShopkeeperModal = async (order) => {
    setReassignShopkeeperModalOrder(order);
    try {
      const { data: shopkeepers } = await supabase
        .from('access_codes')
        .select('*')
        .eq('role', 'shopkeeper');
      setActiveShopkeepersList(shopkeepers || []);
    } catch (e) {
      console.error('Error fetching shopkeepers:', e);
    }
  };

  const handleAssignRider = async (orderId, riderCode) => {
    setIsAssigningRider(true);
    try {
      const { error } = await supabase
        .from('orders')
        .update({ accepted_by_rider: riderCode })
        .eq('id', orderId);

      if (error) {
        showToast('Failed to assign rider: ' + error.message, 'error');
      } else {
        showToast(riderCode ? `Assigned to rider ${riderCode}` : 'Order unassigned (re-opened for claims)', 'success');
        setData(prev => prev.map(o => o.id === orderId ? { ...o, accepted_by_rider: riderCode } : o));
        setReassignModalOrder(null);
      }
    } catch (e) {
      showToast(e.message, 'error');
    } finally {
      setIsAssigningRider(false);
    }
  };

  const handleAssignShopkeeper = async (orderId, shopkeeperCode) => {
    setIsAssigningShopkeeper(true);
    try {
      const updateData = { accepted_by_shopkeeper: shopkeeperCode };
      if (shopkeeperCode && !reassignShopkeeperModalOrder?.status?.startsWith('Preparing')) {
        updateData.status = 'Preparing';
      }
      let { error } = await supabase
        .from('orders')
        .update(updateData)
        .eq('id', orderId);

      // If check constraint fails on status 'Preparing', retry with accepted_by_shopkeeper alone
      if (error && error.code === '23514') {
        const retryRes = await supabase
          .from('orders')
          .update({ accepted_by_shopkeeper: shopkeeperCode })
          .eq('id', orderId);
        error = retryRes.error;
      }

      if (error) {
        showToast('Failed to assign shopkeeper: ' + error.message, 'error');
      } else {
        showToast(shopkeeperCode ? `Assigned to shopkeeper ${shopkeeperCode}` : 'Shopkeeper unassigned (re-opened for claims)', 'success');
        setData(prev => prev.map(o => o.id === orderId ? { ...o, ...updateData } : o));
        setReassignShopkeeperModalOrder(null);
      }
    } catch (e) {
      showToast(e.message, 'error');
    } finally {
      setIsAssigningShopkeeper(false);
    }
  };

  const loadData = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      if (initialTab === 'products' || initialTab === 'grid-products' || initialTab === 'bestsellers') {
        const prods = await db.products.getAll();
        const cats = await db.categories.getAll();
        setCategories(cats || []);
        setAllProductsList(prods || []);
        if (initialTab === 'grid-products') {
          setData(prods || []);
        } else if (initialTab === 'bestsellers') {
          setData(cats || []);
        } else {
          setData(prods || []);
        }
      } else if (initialTab === 'orders' || initialTab === 'refunds') {
        const allOrders = await db.orders.getAllAdmin ? await db.orders.getAllAdmin() : [];
        if (initialTab === 'refunds') {
          setData(allOrders.filter(o => 
            o.status === 'Cancellation Requested' || 
            o.status === 'Cancellation requested' || 
            o.status === 'Refund Requested' || 
            o.status === 'Refund Initiated' || 
            o.status === 'Cancelled' || 
            o.status === 'Cancellation Rejected' ||
            o.substitution_status === 'CANCELLATION_REQUESTED' ||
            o.substitution_status === 'CANCELLATION_REJECTED' ||
            o.substitution_status === 'REFUND_PENDING' ||
            (Number(o.refund_amount) > 0)
          ));
        } else {
          setData(allOrders);
        }

        if (initialTab === 'orders') {
          try {
            const [allComms, allProds, brandConf] = await Promise.all([
              db.commissions.getAll(),
              db.products.getAll(),
              db.branding.get()
            ]);
            const cMap = {};
            (allComms || []).forEach(c => { cMap[c.order_id] = c; });
            setCommissionsMap(cMap);

            const pMap = new Map();
            (allProds || []).forEach(p => pMap.set(p.id, p));
            setProductsMap(pMap);

            if (brandConf) setBrandingConfig(brandConf);
          } catch (cErr) {
            console.warn('Error loading commission context:', cErr);
          }
        }
      } else if (initialTab === 'categories') {
        const cats = await db.categories.getAll();
        setData(cats || []);
      } else if (initialTab === 'banners') {
        const b = await db.WAFER.getAll();
        setData(b || []);
      } else if (initialTab === 'coupons') {
        const c = await db.coupons.getAll();
        setData(c || []);
      } else if (initialTab === 'users') {
        const users = await db.user.getAllUsers();
        setData(users || []);
      }
    } catch(e) {
      console.error(e);
    }
    if (!silent) setLoading(false);
  };

  useEffect(() => {
    loadData(false);

    let channel = null;
    let commChannel = null;

    if (initialTab === 'orders' || initialTab === 'refunds') {
      channel = supabase
        .channel(`admin-orders-realtime-${Date.now()}`)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders' }, (payload) => {
          if (payload?.new) {
            setData(prev => prev.map(item => item.id === payload.new.id ? { ...item, ...payload.new } : item));
          }
        })
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders' }, (payload) => {
          if (payload?.new) {
            setData(prev => [payload.new, ...prev.filter(item => item.id !== payload.new.id)]);
            fetchData(true);
          }
        })
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'orders' }, (payload) => {
          if (payload?.old?.id) {
            setData(prev => prev.filter(item => item.id !== payload.old.id));
          }
        })
        .subscribe();

      commChannel = supabase
        .channel(`admin-commissions-realtime-${Date.now()}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'order_commissions' }, (payload) => {
          if (payload?.new?.order_id) {
            setCommissionsMap(prev => ({ ...prev, [payload.new.order_id]: payload.new }));
          }
        })
        .subscribe();
    }

    return () => {
      if (channel) supabase.removeChannel(channel);
      if (commChannel) supabase.removeChannel(commChannel);
    };
  }, [initialTab]);

  const toggleTheme = () => {
    setTheme(theme === 'light' ? 'dark' : 'light');
  };

  const getSectionTitle = () => {
    switch (initialTab) {
      case 'grid-products': return 'Pinnacle Showcase';
      case 'bestsellers': return 'Bestsellers';
      case 'refunds': return 'Refunds & Cancellations';
      default: return initialTab.charAt(0).toUpperCase() + initialTab.slice(1);
    }
  };

  const handleCalculateCommission = async (order) => {
    setCalculatingCommissionId(order.id);
    try {
      let currentPMap = productsMap;
      if (!currentPMap || currentPMap.size === 0) {
        const prods = await db.products.getAll();
        const freshMap = new Map();
        (prods || []).forEach(p => freshMap.set(p.id, p));
        setProductsMap(freshMap);
        currentPMap = freshMap;
      }
      let currentBrand = brandingConfig;
      if (!currentBrand || currentBrand.shop_commission_percent === undefined) {
        const b = await db.branding.get();
        if (b) {
          setBrandingConfig(b);
          currentBrand = b;
        }
      }

      const calcResult = calculateOrderCommission(order, currentPMap, currentBrand);
      const saved = await db.commissions.save(calcResult);
      setCommissionsMap(prev => ({ ...prev, [order.id]: saved }));
      showToast(`Commission calculated: Shop ₹${saved.shop_share}, Rider ₹${saved.rider_share}, Platform ${saved.platform_share !== null ? `₹${saved.platform_share}` : '(Cost Missing)'}`, 'success');
    } catch (err) {
      console.error('Calculate commission error:', err);
      showToast('Failed to calculate commission: ' + err.message, 'error');
    } finally {
      setCalculatingCommissionId(null);
    }
  };

  const handleBulkCalculateCommissions = async () => {
    const uncalcDelivered = data.filter(o => 
      (o.status || '').toLowerCase() === 'delivered' && 
      !commissionsMap[o.id]
    );

    if (uncalcDelivered.length === 0) {
      showToast('All delivered orders already have calculated commissions.', 'info');
      return;
    }

    setIsBulkCalculating(true);
    try {
      let currentPMap = productsMap;
      if (!currentPMap || currentPMap.size === 0) {
        const prods = await db.products.getAll();
        const freshMap = new Map();
        (prods || []).forEach(p => freshMap.set(p.id, p));
        setProductsMap(freshMap);
        currentPMap = freshMap;
      }
      let currentBrand = brandingConfig;
      if (!currentBrand || currentBrand.shop_commission_percent === undefined) {
        const b = await db.branding.get();
        if (b) {
          setBrandingConfig(b);
          currentBrand = b;
        }
      }

      const results = uncalcDelivered.map(order => 
        calculateOrderCommission(order, currentPMap, currentBrand)
      );
      const savedList = await db.commissions.saveBulk(results);
      setCommissionsMap(prev => {
        const next = { ...prev };
        savedList.forEach(c => { next[c.order_id] = c; });
        return next;
      });
      showToast(`Calculated commissions for ${savedList.length} delivered orders!`, 'success');
    } catch (err) {
      console.error('Bulk calculate error:', err);
      showToast('Failed in bulk calculation: ' + err.message, 'error');
    } finally {
      setIsBulkCalculating(false);
    }
  };

  const openModal = async (item = null) => {
    if (!item && (initialTab === 'grid-products' || initialTab === 'bestsellers')) {
      const allProds = await db.products.getAll();
      setAllProductsList(allProds || []);
      setShowSelectorModal(true);
      return;
    }
    setEditingItem(item);
    setShopkeeperDropdownOpen(false);

    // Fetch shopkeepers list for multi-select dropdown if on products tab
    if (initialTab === 'products' || initialTab === 'grid-products' || initialTab === 'bestsellers') {
      try {
        const { data: sks } = await supabase.from('access_codes').select('*').eq('role', 'shopkeeper');
        setActiveShopkeepersList(sks || []);
      } catch (err) {
        console.error('Error fetching shopkeepers for product form:', err);
      }
    }

    if (initialTab === 'products' || initialTab === 'grid-products' || initialTab === 'bestsellers') {
      setFormData(item ? { ...item, cost_price: item.cost_price ?? '' } : { name: '', price: '', mrp: '', cost_price: '', amount: '', barcode: '', stock_count: -1, is_out_of_stock: false, category_id: categories[0]?.id, is_grid: initialTab === 'grid-products', is_bestseller: initialTab === 'bestsellers', tags: '', shopkeeper_codes: '' });
    } else if (initialTab === 'banners') {
      setFormData(item ? { ...item } : { bg_color: '#F8CB46', order_index: 1 });
    } else if (initialTab === 'categories') {
      setFormData(item ? { ...item } : { name: '', section: 'Grocery' });
    } else if (initialTab === 'users') {
      setFormData(item ? { ...item } : { name: '', phone: '', email: '' });
    } else if (initialTab === 'coupons') {
      setFormData(item ? { ...item } : { code: '', discount_type: 'PERCENTAGE', discount_value: '', min_order_amount: 0, is_active: true });
    }
    setImageFile(null);
    setImageFiles([]);
    setIsModalOpen(true);
  };

  const handleImageChange = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      setImageFile(e.target.files[0]);
      setImageFiles(Array.from(e.target.files));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      if (initialTab === 'banners' && imageFiles.length > 1 && !editingItem) {
        for (let i = 0; i < imageFiles.length; i++) {
          const url = await db.products.uploadImage(imageFiles[i]);
          await db.WAFER.add({ image_url: url, bg_color: formData.bg_color, order_index: formData.order_index + i });
        }
      } else {
        let imageUrl = formData.image_url;
        if (imageFile) {
          imageUrl = await db.products.uploadImage(imageFile);
        }
        
        const payload = { ...formData, image_url: imageUrl };
        if (initialTab === 'products' || initialTab === 'grid-products' || initialTab === 'bestsellers') {
          if (payload.cost_price !== '' && payload.cost_price !== undefined && payload.cost_price !== null) {
            payload.cost_price = parseFloat(payload.cost_price) || 0;
          } else {
            payload.cost_price = null;
          }
          if (editingItem) await db.products.update(editingItem.id, payload);
          else await db.products.add(payload);
        } else if (initialTab === 'banners') {
          if (editingItem) await db.WAFER.update(editingItem.id, payload);
          else await db.WAFER.add(payload);
        } else if (initialTab === 'categories') {
          if (editingItem) await db.categories.update(editingItem.id, payload);
          else await db.categories.add(payload);
        } else if (initialTab === 'coupons') {
          if (editingItem) await db.coupons.update(editingItem.id, payload);
          else await db.coupons.add(payload);
        } else if (initialTab === 'users') {
          if(payload.email === '') delete payload.email;
          if(payload.phone === '') delete payload.phone;
          
          // Save address directly to profiles as the primary address!
          if (editingItem) {
            await supabase.from('profiles').update(payload).eq('id', editingItem.id);
          } else {
             payload.id = 'usr_' + Math.random().toString(36).substr(2, 9);
             await supabase.from('profiles').insert([payload]);
          }
        }
      }
      loadData();
      setIsModalOpen(false);
      showToast('Saved successfully!', 'success');
    } catch (err) {
      showToast('Error saving: ' + err.message, 'error');
    }
    setIsSubmitting(false);
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to remove/delete this item?')) {
      try {
        if (initialTab === 'grid-products') {
          const p = data.find(item => item.id === id);
          if (p) await supabase.from('products').update({ is_grid: false }).eq('id', id);
        } else if (initialTab === 'bestsellers') {
          const p = data.find(item => item.id === id);
          if (p) await supabase.from('products').update({ is_bestseller: false }).eq('id', id);
        } else if (initialTab === 'products') {
          await db.products.delete(id);
        } else if (initialTab === 'orders' || initialTab === 'refunds') {
          await db.orders.delete(id);
        } else if (initialTab === 'banners') {
          await db.WAFER.delete(id);
        } else if (initialTab === 'categories') {
          await db.categories.delete(id);
        } else if (initialTab === 'coupons') {
          await db.coupons.delete(id);
        } else if (initialTab === 'users') {
          await supabase.from('addresses').delete().eq('profile_id', id);
          await supabase.from('orders').delete().eq('profile_id', id);
          const { error } = await supabase.from('profiles').delete().eq('id', id);
          if (error) console.error("Error deleting user:", error);
          setData(prev => prev.filter(u => u.id !== id));
        }
        loadData();
        showToast('Removed successfully!', 'success');
      } catch (err) {
        showToast('Error deleting item', 'error');
      }
    }
  };

  const toggleAvailability = async (order, itemIndex) => {
    if (['Ready for Pickup', 'Out for Delivery', 'Delivered', 'Cancelled'].includes(order.status)) {
      showToast('Cannot mark items Out of Stock after order is Ready for Pickup or Delivered.', 'warning');
      return;
    }

    const updatedItems = [...order.items];
    const currentStatus = updatedItems[itemIndex].is_unavailable;
    const nextStatus = !currentStatus;
    const itemObj = updatedItems[itemIndex];

    updatedItems[itemIndex].is_unavailable = nextStatus;

    // Immediately update product stock_count to 0 if marking OOS
    if (nextStatus && itemObj?.id) {
      try {
        await supabase.from('products').update({
          stock_count: 0,
          is_out_of_stock: true
        }).eq('id', itemObj.id);
      } catch (prodErr) {
        console.warn('Failed to zero product stock in products table:', prodErr);
      }
    }

    const remainingUnavailable = updatedItems.some(i => i.is_unavailable && !i.is_substituted && !i.is_refund_chosen);
    const substitutionStatus = remainingUnavailable ? 'PENDING_CUSTOMER_ACTION' : 'RESOLVED';

    await supabase.from('orders').update({
      items: updatedItems,
      substitution_status: substitutionStatus
    }).eq('id', order.id);

    loadData(true);
    showToast(
      nextStatus ? 'Marked item as Out of Stock (inventory zeroed).' : 'Restored item back to available stock!',
      nextStatus ? 'warning' : 'success'
    );
  };

  const printOrderReceipt = async (order, invoiceType = 'customer') => {
    try {
      // Fetch fresh branding settings or use cached
      let brand = {};
      try {
        brand = await db.branding.get() || {};
      } catch (_) {}

      const appName = brand.app_name || 'Quickly';
      const appTagline = brand.app_tagline || 'Quickly ~ Fastest Delivery';
      const legalName = brand.legal_name || `${appName} Technologies & Co.`;
      const supportEmail = brand.support_email || 'zipitrural@gmail.com';

      const invoiceDate = new Date(order.created_at || Date.now()).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      });
      const invoiceTime = new Date(order.created_at || Date.now()).toLocaleTimeString('en-GB', {
        hour: '2-digit',
        minute: '2-digit'
      });

      const subtotal = (order.items || []).reduce((sum, i) => sum + ((Number(i.price) || 0) * (Number(i.qty) || 1)), 0);
      const isPickup = order.delivery_address?.is_pickup || order.delivery_address?.order_type === 'PICKUP';
      const deliveryCharge = Number(order.delivery_charge) || 0;
      const handlingCharge = Number(order.small_cart_charge) || 0;
      const discountAmount = Number(order.discount_amount) || 0;
      const total = Number(order.total) || 0;

      const addr = order.delivery_address || {};
      const details = addr.details || addr.address || '';
      const cleanAddress = details.split('\n---TAG:')[0] || (isPickup ? 'Store Hubs' : 'Customer Location');

      const isOfficial = invoiceType === 'official';

      const html = `
        <!DOCTYPE html>
        <html>
          <head>
            <title>${isOfficial ? 'Official Tax Invoice' : 'Customer Bill'} - #${order.id.slice(0,8).toUpperCase()}</title>
            <link rel="preconnect" href="https://fonts.googleapis.com">
            <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
            <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
            <style>
              @page { size: A4; margin: 12mm; }
              * { box-sizing: border-box; }
              body { 
                font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif; 
                padding: 24px 28px; 
                color: #111827; 
                max-width: 640px; 
                margin: 0 auto; 
                background: #FFFFFF; 
                font-size: 12.5px; 
                line-height: 1.45; 
              }
              .invoice-top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; border-bottom: 1px solid #E5E7EB; padding-bottom: 14px; }
              .brand-logo-mark { font-family: 'Cinzel', serif; font-size: 20px; font-weight: 800; color: #111827; letter-spacing: -0.3px; line-height: 1.1; }
              .brand-tagline { font-size: 10px; color: #6B7280; letter-spacing: 0.5px; margin-top: 3px; font-weight: 600; text-transform: uppercase; }
              .invoice-title { font-family: 'Plus Jakarta Sans', sans-serif; font-size: 17px; font-weight: 800; letter-spacing: 0.5px; color: #111827; text-align: right; margin: 0; }
              .invoice-badge { display: inline-block; font-size: 9.5px; font-weight: 700; text-transform: uppercase; padding: 2px 8px; border-radius: 4px; margin-top: 4px; ${isOfficial ? 'background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe;' : 'background: #f0fdf4; color: #15803d; border: 1px solid #bbf7d0;'} }
              
              .billed-meta-row { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 18px; }
              .meta-block { max-width: 58%; }
              .meta-title { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.6px; color: #6B7280; margin-bottom: 4px; }
              .meta-text { color: #111827; font-size: 13px; font-weight: 700; }
              .meta-subtext { font-size: 11.5px; color: #4B5563; margin-top: 2px; }
              .meta-right { text-align: right; }

              ${isOfficial ? `
              .official-panel {
                background: #f8fafc;
                border: 1px solid #e2e8f0;
                border-radius: 8px;
                padding: 10px 14px;
                margin-bottom: 18px;
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 10px;
                font-size: 11.5px;
              }
              .official-panel-item strong { color: #64748b; display: block; font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 2px; }
              ` : ''}

              .invoice-table { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
              .invoice-table th { text-align: left; padding: 8px 0; border-top: 1.5px solid #111827; border-bottom: 1.5px solid #111827; font-size: 11px; font-weight: 700; color: #111827; text-transform: uppercase; letter-spacing: 0.5px; }
              .invoice-table td { padding: 8px 0; border-bottom: 1px solid #F1F5F9; color: #111827; font-size: 12px; vertical-align: top; }
              .invoice-table th.num, .invoice-table td.num { text-align: right; }

              .totals-container { display: flex; justify-content: flex-end; margin-bottom: 20px; }
              .totals-table { width: 230px; }
              .totals-row { display: flex; justify-content: space-between; padding: 4px 0; font-size: 12px; color: #4B5563; }
              .totals-row.grand-total { border-top: 1.5px solid #111827; border-bottom: 1.5px solid #111827; margin-top: 6px; padding: 8px 0; font-size: 15px; font-weight: 800; color: #111827; }

              .thank-you-note { font-family: 'Plus Jakarta Sans', sans-serif; font-size: 12px; font-weight: 600; color: #4B5563; margin-bottom: 14px; }
              .payment-info-box { display: flex; justify-content: space-between; align-items: flex-end; padding-top: 14px; border-top: 1px dashed #D1D5DB; }
              .payment-info-title { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.6px; color: #6B7280; margin-bottom: 3px; }
              .signature-mark { font-family: 'Cinzel', serif; font-size: 14px; font-weight: 700; color: #111827; text-align: right; }

              @media print { 
                body { padding: 0; background: #fff; } 
                .no-print { display: none !important; }
              }
            </style>
          </head>
          <body>
            <div class="invoice-top">
              <div>
                <div class="brand-logo-mark">${appName.toUpperCase()}</div>
                <div class="brand-tagline">${appTagline}</div>
              </div>
              <div style="text-align: right;">
                <h1 class="invoice-title">${isOfficial ? 'OFFICIAL INVOICE' : 'CUSTOMER BILL'}</h1>
                <span class="invoice-badge">${isOfficial ? 'Merchant & Operations Record' : 'Customer Receipt'}</span>
              </div>
            </div>

            <div class="billed-meta-row">
              <div class="meta-block">
                <div class="meta-title">BILLED TO:</div>
                <div class="meta-text">${addr.name || order.profiles?.name || 'Customer'}</div>
                ${(addr.phone || order.profiles?.phone) ? `<div class="meta-subtext">${addr.phone || order.profiles?.phone}</div>` : ''}
                <div class="meta-subtext">${cleanAddress}</div>
                ${addr.landmark ? `<div class="meta-subtext">Landmark: ${addr.landmark}</div>` : ''}
                ${addr.village_area ? `<div class="meta-subtext">Area: ${addr.village_area}</div>` : ''}
              </div>

              <div class="meta-right">
                <div style="font-weight: 700; color: #111827;">Invoice #${order.id.slice(0, 8).toUpperCase()}</div>
                <div style="color: #6B7280; font-size: 12px; margin-top: 3px;">${invoiceDate} ${invoiceTime}</div>
                <div style="font-size: 12px; margin-top: 6px; font-weight: 700; color: ${order.status?.toLowerCase().includes('cancel') ? '#DC2626' : '#16A34A'};">
                  Status: ${order.status} (${isPickup ? 'STORE PICKUP' : 'EXPRESS DELIVERY'})
                </div>
              </div>
            </div>

            ${isOfficial ? `
            <!-- Official Operations & Logistics Summary -->
            <div class="official-panel">
              <div class="official-panel-item">
                <strong>Assigned Shopkeeper / Store</strong>
                <span>${order.accepted_by_shopkeeper ? `Code: ${order.accepted_by_shopkeeper}` : 'Main Store Hub'}</span>
              </div>
              <div class="official-panel-item">
                <strong>Assigned Delivery Rider</strong>
                <span>${isPickup ? 'None (Store Pickup)' : (order.accepted_by_rider ? `Rider: ${order.accepted_by_rider}` : 'Unassigned / Pending')}</span>
              </div>
              <div class="official-panel-item">
                <strong>Delivery Handover PIN</strong>
                <span>${order.delivery_otp ? `OTP: ${order.delivery_otp}` : 'Direct Handover'}</span>
              </div>
              <div class="official-panel-item">
                <strong>Fulfillment Mode</strong>
                <span>${isPickup ? 'Store Pickup By Customer' : 'Express Doorstep Delivery'}</span>
              </div>
            </div>
            ` : ''}

            <table class="invoice-table">
              <thead>
                <tr>
                  <th style="width: ${isOfficial ? '45%' : '50%'};">Item</th>
                  ${isOfficial ? '<th style="width: 15%;">SKU / Code</th>' : ''}
                  <th class="num" style="width: 12%;">Qty</th>
                  <th class="num" style="width: 13%;">Price</th>
                  <th class="num" style="width: 15%;">Total</th>
                </tr>
              </thead>
              <tbody>
                ${(order.items || []).map(item => {
                  const qty = Number(item.qty) || 1;
                  const price = Number(item.price) || 0;
                  const lineTotal = qty * price;
                  return `
                    <tr>
                      <td>
                        ${(() => {
                          const isSubstituted = item.is_substituted || !!item.original_item_name || (item.name && item.name.includes('(Substituted for'));
                          const cleanName = item.name.replace(/\s*\(Substituted for.*?\)/i, '').trim();
                          const originalName = item.original_item_name || (item.name.includes('(Substituted for') ? item.name.match(/\(Substituted for (.*?)\)/)?.[1] : null);

                          return `
                            <div style="color: #111827; font-weight: 700; font-size: 12.5px;">${cleanName}</div>
                            ${isSubstituted && originalName ? `
                              <div style="font-size: 11px; color: #6b7280; margin-top: 3px; font-weight: 500;">
                                Substituted for: <span style="text-decoration: line-through; color: #6b7280;">${originalName}</span> ${item.original_item_price ? `(₹${item.original_item_price})` : ''}
                              </div>
                            ` : ''}
                            ${item.is_refund_chosen ? `<div style="font-size: 11px; color: #DC2626; font-weight: 700; margin-top: 2px;">Refund Initiated</div>` : ''}
                          `;
                        })()}
                      </td>
                      ${isOfficial ? `<td style="font-size: 11px; color: #64748b;">${item.barcode || item.shopkeeper_codes || item.id?.slice(0,6) || '-'}</td>` : ''}
                      <td class="num">${qty}</td>
                      <td class="num">₹${price}</td>
                      <td class="num" style="font-weight: 600;">₹${lineTotal}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>

            <div class="totals-container">
              <div class="totals-table">
                <div class="totals-row">
                  <span>Subtotal</span>
                  <span>₹${subtotal}</span>
                </div>
                ${handlingCharge > 0 ? `
                  <div class="totals-row">
                    <span>Handling Fee</span>
                    <span>₹${handlingCharge}</span>
                  </div>
                ` : ''}
                ${deliveryCharge > 0 ? `
                  <div class="totals-row">
                    <span>Delivery Fee</span>
                    <span>₹${deliveryCharge}</span>
                  </div>
                ` : `
                  <div class="totals-row">
                    <span>Delivery Fee</span>
                    <span style="color: #16A34A;">₹0 (Free)</span>
                  </div>
                `}
                ${discountAmount > 0 ? `
                  <div class="totals-row" style="color: #16A34A;">
                    <span>Discount</span>
                    <span>-₹${discountAmount}</span>
                  </div>
                ` : ''}
                <div class="totals-row grand-total">
                  <span>Total Amount</span>
                  <span>₹${total}</span>
                </div>
              </div>
            </div>

            <div class="thank-you-note">
              ${isOfficial ? 'Official Accounting Document' : 'Thank you for ordering with us!'}
            </div>

            <div class="payment-info-box">
              <div>
                <div class="payment-info-title">PAYMENT INFORMATION</div>
                <div style="font-size: 12.5px; color: #374151;">
                  Payment Mode: <strong>${order.payment_method || 'Online (UPI)'}</strong>
                </div>
                <div style="font-size: 11.5px; color: #6B7280; margin-top: 2px;">
                  Issued by ${legalName}
                </div>
              </div>
              <div>
                <div class="signature-mark">${appName} Express</div>
                <div style="font-size: 11px; color: #6B7280; text-align: right; margin-top: 2px;">
                  ${supportEmail}
                </div>
              </div>
            </div>

            <div class="no-print" style="margin-top: 30px; text-align: center;">
              <button onclick="window.print()" style="background:#111827; color:#fff; border:none; padding:12px 28px; border-radius:8px; font-weight:700; cursor:pointer; font-size:13px;">
                Print ${isOfficial ? 'Official Invoice' : 'Customer Bill'}
              </button>
            </div>

            <script>
              var hasPrinted = false;
              window.addEventListener('load', function() {
                if (!hasPrinted) {
                  hasPrinted = true;
                  setTimeout(function() {
                    window.focus();
                    window.print();
                  }, 150);
                }
              });
            </script>
          </body>
        </html>
      `;

      // Method 1: Try standard popup window
      const printWindow = window.open('', '_blank', 'width=600,height=800,menubar=no,toolbar=no,location=no,status=no');
      
      if (printWindow && !printWindow.closed) {
        printWindow.document.open();
        printWindow.document.write(html);
        printWindow.document.close();
        setTimeout(() => {
          try {
            printWindow.focus();
            printWindow.print();
          } catch (_) {}
        }, 500);
      } else {
        // Method 2: Invisible iframe printing fallback
        let printIframe = document.getElementById('zipit-admin-print-frame');
        if (!printIframe) {
          printIframe = document.createElement('iframe');
          printIframe.id = 'zipit-admin-print-frame';
          printIframe.style.position = 'fixed';
          printIframe.style.right = '0';
          printIframe.style.bottom = '0';
          printIframe.style.width = '0px';
          printIframe.style.height = '0px';
          printIframe.style.border = 'none';
          document.body.appendChild(printIframe);
        }
        
        const doc = printIframe.contentWindow.document;
        doc.open();
        doc.write(html);
        doc.close();
        
        setTimeout(() => {
          try {
            printIframe.contentWindow.focus();
            printIframe.contentWindow.print();
          } catch (e) {
            console.error('Iframe print error', e);
          }
        }, 400);
      }
    } catch (err) {
      console.error('Failed to trigger order receipt print:', err);
      showToast('Could not open print window. Please allow popups for this site.', 'error');
    }
  };

  const location = useLocation();
  const navigate = useNavigate();
  const queryParams = new URLSearchParams(location.search);
  const searchParam = queryParams.get('search')?.toLowerCase() || '';
  const viewParam = queryParams.get('view');

  useEffect(() => {
    if (viewParam && data.length > 0) {
      const itemToView = data.find(i => String(i.id) === String(viewParam));
      if (itemToView) {
        openModal(itemToView);
      }
    }
  }, [viewParam, data]);

  const baseData = (initialTab === 'grid-products' && showSelectedGridOnly) ? data.filter(p => p.is_grid) : data;
  const displayedData = searchParam ? baseData.filter(item => 
    item.name?.toLowerCase().includes(searchParam) || 
    item.id?.toLowerCase().includes(searchParam) || 
    item.code?.toLowerCase().includes(searchParam)
  ) : baseData;

  const renderToggleSwitch = (checked, onToggle) => (
    <div 
      onClick={(e) => { e.stopPropagation(); onToggle(); }}
      style={{
        width: '46px',
        height: '26px',
        borderRadius: '13px',
        background: checked ? '#22c55e' : 'var(--color-surface-muted, #cbd5e1)',
        border: checked ? 'none' : '1px solid var(--color-border)',
        position: 'relative',
        cursor: 'pointer',
        transition: 'background 0.2s ease',
        display: 'flex',
        alignItems: 'center',
        padding: '2px',
        flexShrink: 0
      }}
    >
      <div 
        style={{
          width: '20px',
          height: '20px',
          borderRadius: '50%',
          background: '#ffffff',
          boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
          transform: checked ? 'translateX(20px)' : 'translateX(0px)',
          transition: 'transform 0.2s ease'
        }}
      />
    </div>
  );


  return (
    <div className="admin-container">
      {searchParam && (
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--color-surface)', color: 'var(--color-text)', border: '1px solid var(--color-border)', padding: '14px 18px', borderRadius: '12px', marginBottom: '18px', boxShadow: '0 2px 8px rgba(0,0,0,0.04)'}}>
          <span style={{fontSize: '14.5px'}}>Showing search results matching "<strong style={{color: '#0c831f'}}>{searchParam}</strong>"</span>
          <button 
            onClick={() => navigate(location.pathname)} 
            style={{display: 'flex', alignItems: 'center', gap: '6px', background: 'rgba(239, 68, 68, 0.1)', color: '#ef4444', border: '1px solid rgba(239, 68, 68, 0.25)', padding: '6px 14px', borderRadius: '20px', fontSize: '13px', fontWeight: '600', cursor: 'pointer', transition: 'all 0.2s ease'}}
          >
            <X size={15} /> Clear Search
          </button>
        </div>
      )}
      {initialTab === 'grid-products' && (() => {
        const gridCount = allProductsList.filter(item => item.is_grid).length;
        const isFull = gridCount >= 10;
        return (
          <div style={{ marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            {/* Slot counter */}
            <div style={{
              display: 'flex', alignItems: 'center', gap: '8px',
              background: isFull ? 'rgba(239,68,68,0.08)' : 'rgba(12,131,31,0.07)',
              border: `1px solid ${isFull ? 'rgba(239,68,68,0.3)' : 'rgba(12,131,31,0.2)'}`,
              borderRadius: '20px', padding: '6px 14px'
            }}>
              <span style={{ fontSize: '13px', fontWeight: '700', color: isFull ? '#ef4444' : '#0c831f' }}>
                {gridCount} / 10
              </span>
              <span style={{ fontSize: '12px', color: 'var(--color-text-light)' }}>
                {isFull ? '🔴 Showcase Full' : 'slots used'}
              </span>
            </div>
            {/* Filter button */}
            <button
              onClick={() => setShowSelectedGridOnly(!showSelectedGridOnly)}
              style={{ background: showSelectedGridOnly ? '#0c831f' : 'var(--color-surface-muted, #f1f5f9)', color: showSelectedGridOnly ? '#fff' : 'var(--color-text)', border: '1px solid var(--color-border)', padding: '8px 18px', borderRadius: '20px', fontSize: '13px', fontWeight: '600', cursor: 'pointer', transition: 'all 0.2s ease' }}
            >
              {showSelectedGridOnly ? 'Show All Products' : 'Show Selected Only'}
            </button>
          </div>
        );
      })()}
      {initialTab === 'orders' && (
        <div style={{
          marginBottom: '20px',
          background: 'var(--color-surface, #ffffff)',
          border: '1px solid var(--color-border, #e2e8f0)',
          borderRadius: '12px',
          padding: '16px 20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--color-text-light)', fontWeight: 700, letterSpacing: '0.5px' }}>
                Total Orders
              </div>
              <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--color-text)' }}>
                {data.length}
              </div>
            </div>

            <div style={{ width: '1px', height: '32px', background: 'var(--color-border)' }} />

            <div>
              <div style={{ fontSize: '11px', textTransform: 'uppercase', color: '#16a34a', fontWeight: 700, letterSpacing: '0.5px' }}>
                Delivered
              </div>
              <div style={{ fontSize: '20px', fontWeight: 800, color: '#16a34a' }}>
                {data.filter(o => (o.status || '').toLowerCase() === 'delivered').length}
              </div>
            </div>

            <div style={{ width: '1px', height: '32px', background: 'var(--color-border)' }} />

            <div>
              <div style={{ fontSize: '11px', textTransform: 'uppercase', color: '#d97706', fontWeight: 700, letterSpacing: '0.5px' }}>
                Pending Calculation
              </div>
              <div style={{ fontSize: '20px', fontWeight: 800, color: '#d97706' }}>
                {data.filter(o => (o.status || '').toLowerCase() === 'delivered' && !commissionsMap[o.id]).length}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              onClick={handleBulkCalculateCommissions}
              disabled={isBulkCalculating}
              title="Calculate commissions for all delivered orders not yet calculated"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                background: '#0c831f',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '9px 14px',
                fontSize: '12.5px',
                fontWeight: 700,
                cursor: isBulkCalculating ? 'not-allowed' : 'pointer',
                opacity: isBulkCalculating ? 0.7 : 1,
                boxShadow: '0 2px 6px rgba(12, 131, 31, 0.25)'
              }}
            >
              <Calculator size={15} />
              <span>{isBulkCalculating ? 'Calculating...' : 'Calculate All Delivered'}</span>
            </button>

            <button
              onClick={() => navigate('/payouts')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: 'var(--color-surface-muted, #f1f5f9)',
                color: 'var(--color-text)',
                border: '1px solid var(--color-border)',
                borderRadius: '8px',
                padding: '9px 13px',
                fontSize: '12.5px',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              <IndianRupee size={14} />
              <span>Payouts & Rules</span>
            </button>
          </div>
        </div>
      )}
      {initialTab !== 'orders' && initialTab !== 'refunds' && initialTab !== 'grid-products' && initialTab !== 'bestsellers' && (
        <div style={{marginBottom: '20px', display: 'flex', justifyContent: 'flex-end'}}>
          <button onClick={() => openModal()} className="add-btn"><Plus size={18} /> Add New</button>
        </div>
      )}
      {/* TABS REMOVED - AdminLayout handles navigation! */}

      <div className="admin-content">
        {loading ? <div className="admin-loading">Loading data...</div> : (
          <div className="admin-list">
            {displayedData.length === 0 && (
              <div className="empty-state" style={{textAlign: 'center', padding: '48px 20px', color: 'var(--color-text-light)', background: 'var(--color-surface)', borderRadius: '12px', border: '1px solid var(--color-border)'}}>
                No {getSectionTitle().toLowerCase()} found {searchParam ? `matching "${searchParam}"` : ''}.
              </div>
            )}
            {/* PRODUCTS / GRID / BESTSELLERS */}
            {/* 1. REGULAR PRODUCTS */}
            {initialTab === 'products' && displayedData.map(p => (
              <div 
                key={p.id} 
                className="admin-list-item" 
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  borderRadius: '12px',
                  padding: '14px 18px',
                  marginBottom: '12px',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.03)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flex: 1, minWidth: 0 }}>
                  <div style={{ width: '56px', height: '56px', borderRadius: '10px', overflow: 'hidden', background: 'var(--color-surface-muted, #f8fafc)', border: '1px solid var(--color-border)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <img src={p.image_url} alt={p.name} style={{ width: '46px', height: '46px', objectFit: 'contain' }} />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', minWidth: 0 }}>
                    <h3 style={{ margin: 0, fontSize: '15.5px', fontWeight: '700', color: 'var(--color-text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {p.name}
                    </h3>
                    <div className="prod-meta" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      {p.categories && (
                        <span style={{ background: 'var(--color-surface-muted, #f1f5f9)', color: 'var(--color-text-light, #64748b)', padding: '3px 10px', borderRadius: '6px', fontSize: '12.5px', fontWeight: '500', border: '1px solid var(--color-border)' }}>
                          {p.categories.name}
                        </span>
                      )}
                      <span style={{ background: '#dcfce7', color: '#15803d', padding: '3px 10px', borderRadius: '6px', fontSize: '12.5px', fontWeight: '700' }}>
                        ₹{p.price}
                      </span>
                      {p.amount && (
                        <span style={{ background: 'var(--color-surface-muted, #f1f5f9)', color: 'var(--color-text-light, #64748b)', padding: '3px 10px', borderRadius: '6px', fontSize: '12.5px', fontWeight: '500', border: '1px solid var(--color-border)' }}>
                          {p.amount}
                        </span>
                      )}
                      {p.is_wafer && <span style={{ background: '#fef08a', color: '#a16207', padding: '2px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: '600' }}>Wafer</span>}
                      {p.is_grid && <span style={{ background: '#dbeafe', color: '#1e40af', padding: '2px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: '600' }}>Showcase</span>}
                      {p.is_bestseller && <span style={{ background: '#ffedd5', color: '#c2410c', padding: '2px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: '600' }}>Bestseller</span>}
                      {p.stock_count !== undefined && p.stock_count !== -1 && (
                        <span style={{ background: p.stock_count > 0 ? '#e0e7ff' : '#fee2e2', color: p.stock_count > 0 ? '#3730a3' : '#991b1b', padding: '2px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: '600' }}>
                          Stock: {p.stock_count}
                        </span>
                      )}
                      {(p.is_out_of_stock || p.stock_count === 0) && (
                        <span style={{ background: '#fee2e2', color: '#991b1b', padding: '2px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: '700' }}>
                          Out of Stock
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="admin-item-actions" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginLeft: '12px', flexShrink: 0 }}>
                  <button 
                    onClick={() => openModal(p)} 
                    title="Edit Product"
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(59, 130, 246, 0.08)', color: '#3b82f6', border: '1px solid rgba(59, 130, 246, 0.2)', width: '36px', height: '36px', borderRadius: '8px', cursor: 'pointer' }}
                  >
                    <Edit2 size={16} />
                  </button>
                  <button 
                    onClick={() => handleDelete(p.id)} 
                    title="Delete Product"
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(239, 68, 68, 0.08)', color: '#dc2626', border: '1px solid rgba(239, 68, 68, 0.2)', width: '36px', height: '36px', borderRadius: '8px', cursor: 'pointer' }}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}

            {/* 2. PINNACLE SHOWCASE (Screenshot 1) */}
            {initialTab === 'grid-products' && displayedData.map(p => (
              <div 
                key={p.id} 
                className="admin-list-item" 
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  borderRadius: '12px',
                  padding: '12px 18px',
                  marginBottom: '12px',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flex: 1, minWidth: 0 }}>
                  <div style={{ width: '48px', height: '48px', borderRadius: '10px', overflow: 'hidden', background: 'var(--color-surface-muted, #f8fafc)', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <img src={p.image_url} alt={p.name} style={{ width: '40px', height: '40px', objectFit: 'contain' }} />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 }}>
                    <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '700', color: 'var(--color-text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {p.name}
                    </h3>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      {p.is_grid && (
                        <span style={{ background: 'var(--color-surface-muted, #f1f5f9)', color: 'var(--color-text-light, #64748b)', padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: '700' }}>
                          PINNACLE
                        </span>
                      )}
                      {p.categories && (
                        <span style={{ background: 'var(--color-surface-muted, #f1f5f9)', color: 'var(--color-text-light, #64748b)', padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: '700' }}>
                          STICKER: {p.categories.name.toUpperCase()}
                        </span>
                      )}
                      {p.is_bestseller && (
                        <span style={{ background: 'var(--color-surface-muted, #f1f5f9)', color: 'var(--color-text-light, #64748b)', padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: '700' }}>
                          BESTSELLER
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div style={{ marginLeft: '12px', flexShrink: 0 }}>
                  {renderToggleSwitch(!!p.is_grid, async () => {
                    const newVal = !p.is_grid;
                    if (newVal) {
                      const currentCount = allProductsList.filter(item => item.is_grid).length;
                      if (currentCount >= 10) {
                        showToast('Pinnacle Showcase is full! Remove a product first before adding another. (Max 10)', 'warning');
                        return; // Block — do NOT toggle or update DB
                      }
                    }
                    setData(prev => prev.map(item => item.id === p.id ? { ...item, is_grid: newVal } : item));
                    setAllProductsList(prev => prev.map(item => item.id === p.id ? { ...item, is_grid: newVal } : item));
                    await db.products.update(p.id, { ...p, is_grid: newVal });
                  })}
                </div>
              </div>
            ))}

            {/* 3. BESTSELLERS CATEGORY GRID (Screenshot 2) */}
            {initialTab === 'bestsellers' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: '16px', marginTop: '8px' }}>
                {categories.map(cat => {
                  const hasBestseller = allProductsList.some(p => p.category_id === cat.id && p.is_bestseller);
                  return (
                    <div 
                      key={cat.id} 
                      onClick={() => setSelectedBestsellerCategory(cat)}
                      style={{
                        background: 'var(--color-surface)',
                        border: '1px solid var(--color-border)',
                        borderRadius: '14px',
                        padding: '18px 12px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '12px',
                        position: 'relative',
                        cursor: 'pointer',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
                        transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                        textAlign: 'center'
                      }}
                      onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,0,0,0.07)'; }}
                      onMouseLeave={e => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = '0 2px 8px rgba(0,0,0,0.03)'; }}
                    >
                      {hasBestseller && (
                        <div style={{ position: 'absolute', top: '10px', right: '10px', width: '22px', height: '22px', borderRadius: '50%', background: '#10b981', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: '13px', fontWeight: 'bold' }}>
                          ✓
                        </div>
                      )}
                      <div style={{ width: '56px', height: '56px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <img src={cat.image_url} alt={cat.name} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
                      </div>
                      <span style={{ fontSize: '13.5px', fontWeight: '600', color: 'var(--color-text)', lineHeight: '1.2' }}>
                        {cat.name}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            
            {/* ORDERS & REFUNDS */}
            {(initialTab === 'orders' || initialTab === 'refunds') && displayedData.map(o => (
              <div key={o.id} className="admin-list-item admin-order-card" style={{ display: 'flex', flexDirection: 'column', background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: '12px', padding: '18px 20px', marginBottom: '16px', boxShadow: '0 2px 6px rgba(0,0,0,0.04)' }}>
                {/* Top header row */}
                <div className="admin-order-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '14px', borderBottom: '1px solid var(--color-border)', marginBottom: '14px', flexWrap: 'wrap', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, fontSize: '17px', fontWeight: '700', color: 'var(--color-text)' }}>
                      Order #{o.id.slice(0,8).toLowerCase()}
                    </h3>
                    {(o.delivery_address?.is_pickup || o.delivery_address?.order_type === 'PICKUP') ? (
                      <span style={{ 
                        background: '#dcfce7', 
                        color: '#15803d', 
                        border: '1.5px solid #86efac', 
                        padding: '3px 10px', 
                        borderRadius: '20px', 
                        fontSize: '11.5px', 
                        fontWeight: '800',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}>
                        STORE PICKUP
                      </span>
                    ) : (
                      <span style={{ 
                        background: '#e0f2fe', 
                        color: '#0369a1', 
                        border: '1.5px solid #bae6fd', 
                        padding: '3px 10px', 
                        borderRadius: '20px', 
                        fontSize: '11.5px', 
                        fontWeight: '800',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}>
                        HOME DELIVERY
                      </span>
                    )}
                  </div>
                  
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <button 
                      onClick={() => printOrderReceipt(o, 'customer')} 
                      title="Print Customer Bill Receipt"
                      style={{ display: 'flex', alignItems: 'center', gap: '5px', background: 'var(--color-surface-muted, #f1f5f9)', border: '1px solid var(--color-border)', padding: '6px 12px', borderRadius: '8px', cursor: 'pointer', color: 'var(--color-text)', fontSize: '12.5px', fontWeight: '600' }}
                    >
                      <Printer size={14} /> Customer Bill
                    </button>
                    <button 
                      onClick={() => printOrderReceipt(o, 'official')} 
                      title="Print Official Tax & Operations Invoice"
                      style={{ display: 'flex', alignItems: 'center', gap: '5px', background: 'rgba(2, 132, 199, 0.08)', border: '1px solid rgba(2, 132, 199, 0.25)', padding: '6px 12px', borderRadius: '8px', cursor: 'pointer', color: '#0369a1', fontSize: '12.5px', fontWeight: '700' }}
                    >
                      <Printer size={14} /> Official Invoice
                    </button>
                    <select 
                      className={`status-select ${(o.substitution_status === 'CANCELLATION_REQUESTED' ? 'cancellation-requested' : (o.status === 'Refund Requested' ? 'refund-initiated' : o.status)).toLowerCase().replace(/ /g, '-')}`} 
                      value={o.substitution_status === 'CANCELLATION_REQUESTED' ? 'Cancellation Requested' : (o.status === 'Refund Requested' ? 'Refund Initiated' : o.status)} 
                      onChange={async (e) => {
                        const newSelection = e.target.value;
                        const updatePayload = {};

                        if (newSelection === 'Cancelled') {
                          updatePayload.status = 'Cancelled';
                          updatePayload.substitution_status = 'CANCELLED';
                        } else if (newSelection === 'Cancellation Rejected') {
                          updatePayload.substitution_status = 'CANCELLATION_REJECTED';
                          // Keep existing active order status or default to Preparing
                          if (o.status === 'Cancellation requested' || o.status === 'Cancellation Requested' || o.status === 'Cancelled') {
                            updatePayload.status = 'Preparing';
                          }
                        } else if (newSelection === 'Cancellation Requested') {
                          updatePayload.status = 'Cancellation requested';
                          updatePayload.substitution_status = 'CANCELLATION_REQUESTED';
                        } else if (newSelection === 'Refund Initiated') {
                          updatePayload.status = 'Refund Initiated';
                          updatePayload.substitution_status = 'REFUND_INITIATED';
                        } else if (newSelection === 'Refunded') {
                          updatePayload.status = 'Refunded';
                          updatePayload.substitution_status = 'REFUNDED';
                        } else {
                          updatePayload.status = newSelection;
                          updatePayload.substitution_status = null;
                          if (newSelection === 'Preparing' && !o.accepted_by_shopkeeper) {
                            updatePayload.accepted_by_shopkeeper = 'ADMIN';
                          }
                        }

                        setData(prev => prev.map(item => item.id === o.id ? { ...item, ...updatePayload } : item));
                        await supabase.from('orders').update(updatePayload).eq('id', o.id);

                        // Auto-void commission if cancelled or refunded
                        if (['Cancelled', 'Refunded', 'Cancellation Requested', 'Refund Initiated'].includes(newSelection)) {
                          try {
                            await db.commissions.voidOrder(o.id);
                            setCommissionsMap(prev => prev[o.id] ? { ...prev, [o.id]: { ...prev[o.id], status: 'void' } } : prev);
                          } catch (commErr) {
                            console.warn('Error voiding commission for order:', commErr);
                          }
                        }

                        showToast(`Order updated to ${newSelection}`, 'success');
                      }}
                    >
                      {initialTab === 'refunds' ? (
                        <>
                          <option value="Refund Initiated">Refund Initiated</option>
                          <option value="Refunded">Refunded</option>
                          <option value="Cancellation Requested">Cancellation Requested</option>
                          <option value="Cancellation Rejected">Cancellation Rejected</option>
                          <option value="Cancelled">Cancelled</option>
                        </>
                      ) : (
                        <>
                          <option value="Payment Pending">Payment Pending</option>
                          <option value="Placed">Placed</option>
                          <option value="Preparing">Preparing</option>
                          <option value="Ready for Pickup">Ready for Pickup</option>
                          <option value="Out for Delivery">Out for Delivery</option>
                          <option value="Delivered">Delivered</option>
                          <option value="Cancellation Requested">Cancellation Requested</option>
                          <option value="Cancellation Rejected">Cancellation Rejected</option>
                          <option value="Refund Initiated">Refund Initiated</option>
                          <option value="Refunded">Refunded</option>
                          <option value="Cancelled">Cancelled</option>
                        </>
                      )}
                    </select>

                    <button 
                      onClick={() => handleDelete(o.id)} 
                      title="Delete Order" 
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(239, 68, 68, 0.08)', color: '#dc2626', border: '1px solid rgba(239, 68, 68, 0.2)', padding: '6px 10px', borderRadius: '8px', cursor: 'pointer' }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
                
                {/* Bottom details section */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                    <div style={{ fontSize: '15px', color: 'var(--color-text-light)' }}>
                      Customer: <span style={{ color: 'var(--color-text)', fontWeight: '600' }}>
                        {o.profiles?.name || o.delivery_address?.name || 'Customer'}
                        {(o.profiles?.phone || o.delivery_address?.phone) ? ` (${o.profiles?.phone || o.delivery_address?.phone})` : ''}
                      </span>
                    </div>

                    {(o.profiles?.phone || o.delivery_address?.phone) && (
                      <a
                        href={`tel:${o.profiles?.phone || o.delivery_address?.phone}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          background: '#0c831f',
                          color: '#ffffff',
                          padding: '5px 12px',
                          borderRadius: '8px',
                          fontSize: '12px',
                          fontWeight: 700,
                          textDecoration: 'none',
                          boxShadow: '0 2px 6px rgba(12, 131, 31, 0.25)'
                        }}
                      >
                        <Phone size={13} />
                        <span>Call Customer</span>
                      </a>
                    )}
                  </div>

                  {/* Delivery Location OR Store Pickup Highlight */}
                  {o.delivery_address && (
                    (o.delivery_address?.is_pickup || o.delivery_address?.order_type === 'PICKUP') ? (
                      <div style={{
                        background: '#f0fdf4',
                        border: '1.5px solid #86efac',
                        borderRadius: '10px',
                        padding: '10px 14px',
                        margin: '6px 0',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13.5px', fontWeight: 800, color: '#15803d' }}>
                          <span>CUSTOMER WILL PICK UP FROM STORE</span>
                        </div>
                        <div style={{ fontSize: '12.5px', color: '#166534', fontWeight: 600 }}>
                          Ready Estimate: {o.delivery_address?.pickup_time_estimate || 'Ready in ~1 hour'}
                        </div>
                        <div style={{ fontSize: '12px', color: '#14532d' }}>
                          Store Location: {o.delivery_address?.store_location || 'Zipit Store Hubs'}
                        </div>
                        <div style={{ fontSize: '11px', color: '#15803d', fontWeight: 700, marginTop: '2px' }}>
                          Pack all items and keep aside on the pickup counter. NO RIDER ASSIGNED.
                        </div>
                      </div>
                    ) : (
                      <div style={{
                        background: 'rgba(12, 131, 31, 0.08)',
                        border: '1px solid rgba(12, 131, 31, 0.25)',
                        borderRadius: '10px',
                        padding: '8px 12px',
                        margin: '4px 0',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 700, color: '#0c831f' }}>
                          <MapPin size={15} />
                          <span>{o.delivery_address.village_area || o.delivery_address.type || 'Village Delivery Location'}</span>
                        </div>

                        {o.delivery_address.landmark && (
                          <div style={{ fontSize: '13px', fontWeight: 700, color: '#dc2626' }}>
                            Landmark: {o.delivery_address.landmark}
                          </div>
                        )}

                        {o.delivery_address.family_head && (
                          <div style={{ fontSize: '12.5px', color: 'var(--color-text)', fontWeight: 600 }}>
                            House / Family: {o.delivery_address.family_head}
                          </div>
                        )}

                        <div style={{ fontSize: '12px', color: 'var(--color-text-light)' }}>
                          {o.delivery_address.details || o.delivery_address.full_address}
                          {o.delivery_address.alt_phone ? ` • Alt Phone: ${o.delivery_address.alt_phone}` : ''}
                        </div>
                      </div>
                    )
                  )}

                  <div style={{ fontSize: '15px', color: 'var(--color-text-light)' }}>
                    Total: <span style={{ color: 'var(--color-text)', fontWeight: '600' }}>₹{o.total}</span>
                    <span style={{ margin: '0 8px', color: 'var(--color-border)' }}>|</span>
                    Payment: <span style={{ color: '#0c831f', fontWeight: '600' }}>{o.payment_method || 'COD / UPI'}</span>
                  </div>

                  {/* Refund Due / Difference Report */}
                  {(Number(o.refund_amount) > 0 || o.substitution_status === 'REFUND_PENDING' || o.status === 'Refund Initiated' || o.status === 'Refund Requested') && (
                    <div style={{
                      background: '#fff1f2',
                      border: '1.5px solid #fecdd3',
                      borderRadius: '10px',
                      padding: '10px 14px',
                      margin: '6px 0',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px'
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                        <span style={{ fontSize: '13px', fontWeight: 800, color: '#e11d48' }}>
                          REFUND REPORT: ₹{o.refund_amount || 0} still to be refunded to customer
                        </span>
                        <span style={{ fontSize: '11px', background: '#ffe4e6', color: '#be123c', padding: '2px 8px', borderRadius: '4px', fontWeight: 700 }}>
                          REFUND PENDING
                        </span>
                      </div>
                      {o.refund_reason && (
                        <div style={{ fontSize: '12px', color: '#9f1239', fontWeight: 500 }}>
                          {o.refund_reason}
                        </div>
                      )}
                    </div>
                  )}

                  <div style={{ fontSize: '14.5px', color: 'var(--color-text-light)', marginBottom: '4px' }}>
                    Items: <span style={{ color: 'var(--color-text)', fontWeight: '500' }}>{o.items?.length || 0} items</span>
                  </div>

                  {/* Shopkeeper & Rider Assignment Information */}
                  <div style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '10px',
                    padding: '10px 12px',
                    background: 'var(--color-surface-muted, #f8fafc)',
                    border: '1px dashed var(--color-border, #e2e8f0)',
                    borderRadius: '10px',
                    margin: '4px 0 8px 0',
                    alignItems: 'center'
                  }}>
                    {/* Shopkeeper Status */}
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', flexWrap: 'wrap' }}>
                      <UserCheck size={15} color={o.accepted_by_shopkeeper ? '#15803d' : '#94a3b8'} />
                      <span style={{ color: 'var(--color-text-light)' }}>Shopkeeper:</span>
                      {o.accepted_by_shopkeeper ? (
                        <span style={{ background: '#dcfce7', color: '#15803d', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', border: '1px solid #86efac' }}>
                          ✓ {o.accepted_by_shopkeeper}
                        </span>
                      ) : (
                        <span style={{ background: '#f1f5f9', color: '#64748b', fontWeight: 600, padding: '2px 8px', borderRadius: '6px' }}>
                          Pending Acceptance
                        </span>
                      )}

                      {/* Manual Shopkeeper Re-assignment trigger button */}
                      <button
                        type="button"
                        onClick={() => openReassignShopkeeperModal(o)}
                        style={{
                          background: '#f1f5f9',
                          border: '1px solid var(--color-border)',
                          borderRadius: '6px',
                          padding: '2px 8px',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          color: '#15803d'
                        }}
                      >
                        {o.accepted_by_shopkeeper ? 'Change Shopkeeper' : 'Assign Shopkeeper'}
                      </button>
                    </div>

                    <span style={{ color: 'var(--color-border)' }}>•</span>

                    {/* Rider Status */}
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', flexWrap: 'wrap' }}>
                      <Bike size={15} color={(o.delivery_address?.is_pickup || o.delivery_address?.order_type === 'PICKUP') ? '#94a3b8' : o.accepted_by_rider ? '#0284c7' : '#94a3b8'} />
                      <span style={{ color: 'var(--color-text-light)' }}>Rider / Delivery:</span>
                      {(o.delivery_address?.is_pickup || o.delivery_address?.order_type === 'PICKUP') ? (
                        <span style={{ background: '#f3f4f6', color: '#6b7280', fontWeight: 700, padding: '2px 8px', borderRadius: '6px' }}>
                          No Rider (Store Pickup)
                        </span>
                      ) : o.accepted_by_rider ? (
                        <span style={{ background: '#e0f2fe', color: '#0369a1', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', border: '1px solid #bae6fd' }}>
                          {o.accepted_by_rider}
                        </span>
                      ) : (
                        <span style={{ background: '#fef3c7', color: '#b45309', fontWeight: 600, padding: '2px 8px', borderRadius: '6px' }}>
                          Unclaimed (Waiting for Rider)
                        </span>
                      )}

                      {/* Manual Rider Re-assignment trigger button */}
                      {!(o.delivery_address?.is_pickup || o.delivery_address?.order_type === 'PICKUP') && (
                        <button
                          type="button"
                          onClick={() => openReassignModal(o)}
                          style={{
                            background: '#f1f5f9',
                            border: '1px solid #cbd5e1',
                            color: '#334155',
                            padding: '2px 8px',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: 700,
                            cursor: 'pointer',
                            marginLeft: '4px'
                          }}
                        >
                          Re-assign Rider
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Item Chips */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '4px' }}>
                    {o.items?.map((item, i) => {
                      const isRefundChosen = item.is_refund_chosen || item.status === 'REFUND_REQUESTED' || item.status === 'REFUNDED_SUBSTITUTE';
                      const isSubbed = item.is_substituted;
                      const isOosOnly = item.is_unavailable && !isSubbed && !isRefundChosen;

                      return (
                        <div 
                          key={i} 
                          style={{
                            background: isSubbed 
                              ? '#dcfce7' 
                              : isRefundChosen
                              ? '#fee2e2'
                              : isOosOnly 
                              ? 'rgba(239, 68, 68, 0.15)' 
                              : 'var(--color-surface-muted, #f1f5f9)',
                            color: isSubbed 
                              ? '#15803d' 
                              : isRefundChosen
                              ? '#dc2626'
                              : isOosOnly 
                              ? '#dc2626' 
                              : 'var(--color-text)',
                            padding: '6px 12px',
                            borderRadius: '8px',
                            fontSize: '13px',
                            fontWeight: '600',
                            border: isSubbed ? '1px solid #86efac' : isRefundChosen ? '1px solid #fca5a5' : '1px solid var(--color-border)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px'
                          }}
                        >
                          <span style={{ textDecoration: isOosOnly ? 'line-through' : 'none' }}>
                            {item.qty}x {item.name} (₹{item.price})
                          </span>
                          {isSubbed && (
                            <span style={{ background: '#166534', color: '#fff', fontSize: '10px', padding: '2px 6px', borderRadius: '4px', textTransform: 'uppercase', textDecoration: 'none' }}>
                              Substituted by Customer
                            </span>
                          )}
                          {isRefundChosen && (
                            <span style={{ background: '#dc2626', color: '#fff', fontSize: '10px', padding: '2px 6px', borderRadius: '4px', textTransform: 'uppercase', fontWeight: 'bold', textDecoration: 'none' }}>
                              Customer Chose Refund
                            </span>
                          )}
                          {!isSubbed && !isRefundChosen && !['Ready for Pickup', 'Out for Delivery', 'Delivered', 'Cancelled'].includes(o.status) && (
                            isOosOnly ? (
                              <button 
                                onClick={() => toggleAvailability(o, i)} 
                                title="Reverse to In Stock"
                                style={{ background: '#dcfce7', color: '#15803d', border: '1px solid #86efac', borderRadius: '4px', padding: '2px 7px', fontSize: '10px', cursor: 'pointer', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '3px', textDecoration: 'none' }}
                              >
                                ↩ Restore In Stock
                              </button>
                            ) : (
                              <button 
                                onClick={() => toggleAvailability(o, i)} 
                                title="Mark Out of Stock"
                                style={{ background: '#fee2e2', color: '#991b1b', border: '1px solid #fca5a5', borderRadius: '4px', padding: '1px 5px', fontSize: '10px', cursor: 'pointer', fontWeight: 'bold', textDecoration: 'none' }}
                              >
                                OOS
                              </button>
                            )
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Commissions & Margins Card */}
                  {(() => {
                    const isDelivered = (o.status || '').toLowerCase() === 'delivered';
                    const comm = commissionsMap[o.id];
                    const isCalculatingThis = calculatingCommissionId === o.id;

                    if (!isDelivered && !comm) return null;

                    const isVoid = comm?.status === 'void';
                    const isPaid = comm?.status === 'paid';
                    const isNegativeMargin = comm && comm.platform_share !== null && Number(comm.platform_share) < 0;

                    return (
                      <div style={{
                        marginTop: '14px',
                        padding: '14px',
                        background: isVoid
                          ? 'var(--color-surface-muted, #f8fafc)'
                          : isNegativeMargin
                            ? 'rgba(239, 68, 68, 0.05)'
                            : 'rgba(12, 131, 31, 0.04)',
                        border: `1px solid ${
                          isVoid
                            ? 'var(--color-border, #e2e8f0)'
                            : isNegativeMargin
                              ? 'rgba(239, 68, 68, 0.35)'
                              : 'rgba(12, 131, 31, 0.22)'
                        }`,
                        borderRadius: '10px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px'
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '12.5px', fontWeight: 800, color: isVoid ? 'var(--color-text-light, #64748b)' : isNegativeMargin ? '#dc2626' : '#0c831f', display: 'flex', alignItems: 'center', gap: '5px' }}>
                              <IndianRupee size={14} /> Commissions & Margins
                            </span>
                            {comm && (
                              <span style={{
                                fontSize: '10px',
                                fontWeight: 800,
                                textTransform: 'uppercase',
                                padding: '2px 8px',
                                borderRadius: '6px',
                                letterSpacing: '0.3px',
                                background: isPaid ? '#dcfce7' : isVoid ? '#fee2e2' : '#fef3c7',
                                color: isPaid ? '#15803d' : isVoid ? '#b91c1c' : '#b45309',
                                border: `1px solid ${isPaid ? '#86efac' : isVoid ? '#fca5a5' : '#fde68a'}`
                              }}>
                                {isPaid ? 'PAID OUT' : isVoid ? 'VOID (CANCELLED)' : 'PENDING PAYOUT'}
                              </span>
                            )}
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            {comm && !isVoid && (
                              <button
                                type="button"
                                onClick={() => navigate('/payouts')}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  background: 'transparent',
                                  border: '1px solid var(--color-border, #cbd5e1)',
                                  borderRadius: '8px',
                                  padding: '5px 10px',
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  color: 'var(--color-text-light, #475569)',
                                  cursor: 'pointer'
                                }}
                              >
                                <span>Payouts →</span>
                              </button>
                            )}
                            {isDelivered && (
                              <button
                                type="button"
                                onClick={() => handleCalculateCommission(o)}
                                disabled={isCalculatingThis}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  background: comm ? 'var(--color-surface, #ffffff)' : '#0c831f',
                                  border: comm ? '1px solid var(--color-border, #cbd5e1)' : 'none',
                                  borderRadius: '8px',
                                  padding: '5px 12px',
                                  fontSize: '11.5px',
                                  fontWeight: 700,
                                  color: comm ? 'var(--color-text, #0f172a)' : '#ffffff',
                                  cursor: isCalculatingThis ? 'not-allowed' : 'pointer',
                                  boxShadow: '0 1px 2px rgba(0,0,0,0.06)'
                                }}
                              >
                                <Calculator size={13} color={comm ? '#0c831f' : '#ffffff'} />
                                <span>{isCalculatingThis ? 'Calculating...' : (comm ? 'Recalculate' : 'Calculate Commission')}</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {comm ? (
                          <div style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
                            gap: '8px'
                          }}>
                            <div style={{ background: 'var(--color-surface, #ffffff)', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--color-border, #e2e8f0)' }}>
                              <div style={{ color: 'var(--color-text-light, #64748b)', fontSize: '10.5px', fontWeight: 600 }}>Basket</div>
                              <div style={{ fontWeight: 800, fontSize: '13px', color: 'var(--color-text, #0f172a)', marginTop: '2px' }}>₹{Number(comm.subtotal || 0).toFixed(2)}</div>
                            </div>
                            <div style={{ background: 'var(--color-surface, #ffffff)', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--color-border, #e2e8f0)' }}>
                              <div style={{ color: 'var(--color-text-light, #64748b)', fontSize: '10.5px', fontWeight: 600 }}>Platform Fee</div>
                              <div style={{ fontWeight: 800, fontSize: '13px', color: 'var(--color-text, #0f172a)', marginTop: '2px' }}>
                                ₹{Math.max(0, Number(comm.subtotal || 0) - Number(comm.shop_share || 0)).toFixed(2)}
                              </div>
                            </div>
                            <div style={{ background: 'var(--color-surface, #ffffff)', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--color-border, #e2e8f0)' }}>
                              <div style={{ color: 'var(--color-text-light, #64748b)', fontSize: '10.5px', fontWeight: 600 }}>
                                Delivery{Number(comm.small_order_fee) > 0 ? ' + Small' : ''}
                              </div>
                              <div style={{ fontWeight: 800, fontSize: '13px', color: 'var(--color-text, #0f172a)', marginTop: '2px' }}>
                                ₹{(Number(comm.delivery_fee || 0) + Number(comm.small_order_fee || 0)).toFixed(2)}
                              </div>
                            </div>
                            <div style={{ background: 'var(--color-surface, #ffffff)', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--color-border, #e2e8f0)' }}>
                              <div style={{ color: 'var(--color-text-light, #64748b)', fontSize: '10.5px', fontWeight: 600 }}>Shop Payout</div>
                              <div style={{ fontWeight: 800, fontSize: '13px', color: '#0c831f', marginTop: '2px' }}>₹{Number(comm.shop_share || 0).toFixed(2)}</div>
                            </div>
                            <div style={{ background: 'var(--color-surface, #ffffff)', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--color-border, #e2e8f0)' }}>
                              <div style={{ color: 'var(--color-text-light, #64748b)', fontSize: '10.5px', fontWeight: 600 }}>Rider Payout</div>
                              <div style={{ fontWeight: 800, fontSize: '13px', color: '#0284c7', marginTop: '2px' }}>₹{Number(comm.rider_share || 0).toFixed(2)}</div>
                            </div>
                            <div style={{ background: 'var(--color-surface, #ffffff)', padding: '8px 10px', borderRadius: '8px', border: `1px solid ${isNegativeMargin ? '#fca5a5' : 'var(--color-border, #e2e8f0)'}` }}>
                              <div style={{ color: 'var(--color-text-light, #64748b)', fontSize: '10.5px', fontWeight: 600 }}>Net Platform</div>
                              <div style={{
                                fontWeight: 800,
                                fontSize: '13px',
                                marginTop: '2px',
                                color: comm.platform_share === null ? '#d97706' : (isNegativeMargin ? '#ef4444' : '#16a34a')
                              }}>
                                {comm.platform_share !== null && comm.platform_share !== undefined ? (
                                  <>
                                    ₹{Number(comm.platform_share).toFixed(2)}
                                    {isNegativeMargin && <span style={{ fontSize: '10px', marginLeft: '4px' }}>(Loss)</span>}
                                  </>
                                ) : (
                                  <span style={{ fontStyle: 'italic', fontSize: '11px' }}>N/A</span>
                                )}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div style={{ fontSize: '12px', color: 'var(--color-text-light, #64748b)' }}>
                            Delivered order ready for snapshot calculation. Click <strong>Calculate Commission</strong> to record shop, rider, and platform shares.
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>
            ))}

            {/* USERS */}
            {initialTab === 'users' && displayedData.map(u => (
              <div key={u.id} className="admin-list-item">
                <div className="admin-item-img" style={{background: '#f3f4f6', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#6b7280', fontWeight: 'bold'}}>
                  {u.name ? u.name.charAt(0).toUpperCase() : 'U'}
                </div>
                <div className="admin-item-info">
                  <h3>{u.name || 'Unknown User'}</h3>
                  <div className="prod-meta">
                    {u.phone && <span className="tag-pill" style={{background: '#e0f2fe', color: '#0369a1'}}>{u.phone}</span>}
                    {u.email && <span className="tag-pill" style={{background: '#f3f4f6'}}>{u.email}</span>}
                  </div>
                </div>
                <div className="admin-item-actions">
                  <button className="edit-btn" onClick={() => setViewUser(u)} title="View User"><Eye size={16}/></button>
                  <button className="edit-btn" onClick={() => openModal(u)} title="Edit User"><Edit2 size={16}/></button>
                  <button className="delete-btn" onClick={() => handleDelete(u.id)} title="Delete User"><Trash2 size={16}/></button>
                </div>
              </div>
            ))}

            {/* BANNERS */}
            {initialTab === 'banners' && displayedData.map(b => (
              <div key={b.id} className="admin-list-item">
                <img src={b.image_url} alt="" className="admin-item-img" style={{width: 100, borderRadius: '4px'}} />
                <div className="admin-item-info">
                  <h3>Banner #{b.id}</h3>
                  <div className="prod-meta">
                    <span className="tag-pill">Order: {b.order_index}</span>
                  </div>
                </div>
                <div className="admin-item-actions">
                  <button className="edit-btn" onClick={() => openModal(b)}><Edit2 size={16}/></button>
                  <button className="delete-btn" onClick={() => handleDelete(b.id)}><Trash2 size={16}/></button>
                </div>
              </div>
            ))}
            
            {/* COUPONS */}
            {initialTab === 'coupons' && displayedData.map(c => (
              <div key={c.id} className="admin-list-item">
                <div className="admin-item-info">
                  <h3>{c.code}</h3>
                  <div className="prod-meta">
                    <span className="tag-pill" style={{background: '#e0f2fe', color: '#0369a1'}}>{c.discount_type}</span>
                    {c.discount_type !== 'FREE_DELIVERY' && <span className="tag-pill">Value: {c.discount_value}</span>}
                    <span className="tag-pill">Min Order: ₹{c.min_order_amount}</span>
                    <span className="tag-pill" style={{background: c.is_active ? '#dcfce7' : '#fee2e2', color: c.is_active ? '#166534' : '#991b1b'}}>
                      {c.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                </div>
                <div className="admin-item-actions">
                  <button className="edit-btn" onClick={() => openModal(c)}><Edit2 size={16}/></button>
                  <button className="delete-btn" onClick={() => handleDelete(c.id)}><Trash2 size={16}/></button>
                </div>
              </div>
            ))}

            {/* CATEGORIES */}
            {initialTab === 'categories' && displayedData.map(c => (
              <div key={c.id} className="admin-list-item">
                <img src={c.image_url} alt="" className="admin-item-img" />
                <div className="admin-item-info">
                  <h3>{c.name}</h3>
                </div>
                <div className="admin-item-actions">
                  <button className="edit-btn" onClick={() => openModal(c)}><Edit2 size={16}/></button>
                  <button className="delete-btn" onClick={() => handleDelete(c.id)}><Trash2 size={16}/></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* VIEW USER MODAL */}
      {viewUser && createPortal(
        <div className="admin-modal-overlay" onClick={() => setViewUser(null)}>
          <div className="admin-modal" onClick={e => e.stopPropagation()}>
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px'}}>
              <h2 style={{margin: 0}}>User Details</h2>
              <button onClick={() => setViewUser(null)} style={{background:'none',border:'none',cursor:'pointer',color:'var(--color-text)'}}><X size={20}/></button>
            </div>
            <div style={{background: 'var(--color-background)', padding: '16px', borderRadius: '12px'}}>
               <p style={{margin: '0 0 12px 0'}}><strong>ID:</strong> <br/><span style={{fontSize: '13px', color: 'var(--color-text-light)'}}>{viewUser.id}</span></p>
               <p style={{margin: '0 0 12px 0'}}><strong>Name:</strong> {viewUser.name || 'N/A'}</p>
               <p style={{margin: '0 0 12px 0'}}><strong>Phone:</strong> {viewUser.phone || 'N/A'}</p>
               <p style={{margin: '0 0 12px 0'}}><strong>Email:</strong> {viewUser.email || 'N/A'}</p>
               <p style={{margin: '0 0 12px 0'}}><strong>Address:</strong> {viewUser.address || 'N/A'}</p>
               <p style={{margin: '0'}}><strong>Joined:</strong> {new Date(viewUser.created_at).toLocaleDateString()}</p>
            </div>
            <div className="admin-modal-footer" style={{marginTop: '24px'}}>
              <button className="cancel-btn" onClick={() => setViewUser(null)}>Close</button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ADD/EDIT MODAL */}
      {isModalOpen && createPortal(
        <div className="admin-modal-overlay" onClick={() => !isSubmitting && setIsModalOpen(false)}>
          <div className="admin-modal" onClick={e => e.stopPropagation()}>
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px'}}>
              <h2 style={{margin: 0}}>{editingItem ? 'Edit' : 'Add'} {getSectionTitle().replace('Manage ', '')}</h2>
              <button onClick={() => setIsModalOpen(false)} style={{background:'none',border:'none',cursor:'pointer',color:'var(--color-text)'}}><X size={20}/></button>
            </div>
            
            <form onSubmit={handleSubmit}>
              {(initialTab === 'products' || initialTab === 'grid-products' || initialTab === 'bestsellers') && (
                <>
                  <div className="form-group">
                    <label>Product Name</label>
                    <input type="text" className="admin-input" value={formData.name||''} onChange={e=>setFormData({...formData, name:e.target.value})} required/>
                  </div>
                  <div className="form-group">
                    <label>Category</label>
                    <select className="admin-input" value={formData.category_id||''} onChange={e=>setFormData({...formData, category_id:e.target.value})} required>
                      <option value="">Select Category</option>
                      {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div className="form-row">
                    <div className="form-group half">
                      <label>Selling Price (₹)</label>
                      <input type="number" className="admin-input" value={formData.price||''} onChange={e=>setFormData({...formData, price:e.target.value})} required/>
                    </div>
                    <div className="form-group half">
                      <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>MRP (₹)</span>
                        {formData.mrp && Number(formData.mrp) > Number(formData.price) && (
                          <span style={{ fontSize: '11px', color: '#16a34a', fontWeight: '800' }}>
                            {Math.round(((Number(formData.mrp) - Number(formData.price)) / Number(formData.mrp)) * 100)}% OFF
                          </span>
                        )}
                      </label>
                      <input 
                        type="number" 
                        className="admin-input" 
                        placeholder="Optional (e.g. 120)" 
                        value={formData.mrp||''} 
                        onChange={e=>setFormData({...formData, mrp:e.target.value})}
                      />
                    </div>
                  </div>

                  <div className="form-row">
                    <div className="form-group half">
                      <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>Wholesale Cost Price (₹)</span>
                        <span style={{ fontSize: '11px', color: 'var(--color-text-light)' }}>Margin calculation</span>
                      </label>
                      <input 
                        type="number" 
                        step="0.01"
                        className="admin-input" 
                        placeholder="Procurement cost (e.g. 75)" 
                        value={formData.cost_price ?? ''} 
                        onChange={e => setFormData({...formData, cost_price: e.target.value})}
                      />
                    </div>
                    <div className="form-group half">
                      <label>Amount (e.g. 1kg, 500ml)</label>
                      <input type="text" className="admin-input" value={formData.amount||''} onChange={e=>setFormData({...formData, amount:e.target.value})} required/>
                    </div>
                  </div>

                  <div className="form-group">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '5px', margin: 0 }}>
                        <Barcode size={14} color="#2563eb" /> Barcode (EAN/UPC)
                      </label>
                      <button
                        type="button"
                        onClick={() => setIsBarcodeScannerOpen(true)}
                        style={{
                          background: '#eff6ff',
                          color: '#2563eb',
                          border: '1px solid #bfdbfe',
                          borderRadius: '8px',
                          padding: '3px 8px',
                          fontSize: '11px',
                          fontWeight: '800',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          cursor: 'pointer'
                        }}
                      >
                        <Camera size={12} /> Scan Camera
                      </button>
                    </div>
                      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                        <input 
                          type="text" 
                          className="admin-input" 
                          placeholder="Scan camera or type barcode" 
                          value={formData.barcode||''} 
                          onChange={e=>setFormData({...formData, barcode:e.target.value.trim()})}
                          style={{ paddingRight: '36px' }}
                        />
                        <button
                          type="button"
                          onClick={() => setIsBarcodeScannerOpen(true)}
                          title="Open Camera Barcode Scanner"
                          style={{
                            position: 'absolute',
                            right: '6px',
                            background: 'transparent',
                            border: 'none',
                            color: '#2563eb',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: '4px'
                          }}
                        >
                          <Scan size={18} />
                        </button>
                      </div>
                    </div>
                  <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', margin: '14px 0'}}>
                    <label className={`checkbox-pill ${formData.is_grid ? 'active' : ''}`}>
                      <input type="checkbox" checked={formData.is_grid||false} onChange={e=>setFormData({...formData, is_grid:e.target.checked})} style={{display:'none'}}/>
                      <span>Pinnacle Showcase</span>
                    </label>
                    <label className={`checkbox-pill ${formData.is_bestseller ? 'active' : ''}`}>
                      <input type="checkbox" checked={formData.is_bestseller||false} onChange={e=>setFormData({...formData, is_bestseller:e.target.checked})} style={{display:'none'}}/>
                      <span>Bestseller Badge</span>
                    </label>
                    <label className={`checkbox-pill ${formData.is_wafer ? 'active' : ''}`}>
                      <input type="checkbox" checked={formData.is_wafer||false} onChange={e=>setFormData({...formData, is_wafer:e.target.checked})} style={{display:'none'}}/>
                      <span>Wafer Price Tag</span>
                    </label>
                    <label className={`checkbox-pill ${formData.is_out_of_stock ? 'active-red' : ''}`}>
                      <input 
                        type="checkbox" 
                        checked={formData.is_out_of_stock || false} 
                        onChange={e => {
                          const checked = e.target.checked;
                          setFormData({
                            ...formData, 
                            is_out_of_stock: checked,
                            stock_count: checked ? 0 : (formData.stock_count === 0 ? -1 : (formData.stock_count ?? -1))
                          });
                        }} 
                        style={{display:'none'}}
                      />
                      <span>Force Out of Stock</span>
                    </label>
                  </div>
                  <div className="form-group">
                    <label>Sticker (Optional)</label>
                    <input type="text" className="admin-input" placeholder="e.g. 20% OFF" value={formData.sticker||''} onChange={e=>setFormData({...formData, sticker:e.target.value})}/>
                  </div>
                  <div className="form-group">
                    <label>Product Search Tags (Comma-separated)</label>
                    <input 
                      type="text" 
                      className="admin-input" 
                      placeholder="e.g. doodh, dairy, morning, snacks, breakfast" 
                      value={formData.tags||''} 
                      onChange={e=>setFormData({...formData, tags:e.target.value})}
                    />
                    <small style={{ fontSize: '11.5px', color: 'var(--color-text-light)', marginTop: '4px', display: 'block' }}>
                      Keywords and synonyms for search bar and voice query algorithm.
                    </small>
                  </div>

                  {/* Shopkeeper Availability Tag & Multi-select Dropdown */}
                  <div className="form-group" style={{ position: 'relative' }}>
                    <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>Shopkeeper Availability Assignment</span>
                      {formData.shopkeeper_codes && (
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, shopkeeper_codes: '' })}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#ef4444',
                            fontSize: '11px',
                            fontWeight: '700',
                            cursor: 'pointer',
                            padding: 0
                          }}
                        >
                          Clear All (Available to All)
                        </button>
                      )}
                    </label>

                    {/* Trigger Input / Box */}
                    <div 
                      onClick={() => setShopkeeperDropdownOpen(prev => !prev)}
                      style={{
                        minHeight: '44px',
                        padding: '8px 12px',
                        borderRadius: '12px',
                        border: shopkeeperDropdownOpen ? '2px solid #2563eb' : '1px solid var(--color-border)',
                        background: 'var(--color-surface)',
                        cursor: 'pointer',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: '6px',
                        boxShadow: shopkeeperDropdownOpen ? '0 0 0 3px rgba(37,99,235,0.1)' : 'none',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      {(() => {
                        const selectedCodes = (formData.shopkeeper_codes || '')
                          .split(',')
                          .map(s => s.trim().toUpperCase())
                          .filter(Boolean);

                        if (selectedCodes.length === 0) {
                          return (
                            <span style={{ color: 'var(--color-text-light)', fontSize: '13px' }}>
                              🏪 Click to select Shopkeepers (Default: Available to all shopkeepers)
                            </span>
                          );
                        }

                        return selectedCodes.map(code => {
                          const skObj = (activeShopkeepersList || []).find(s => s.code?.toUpperCase() === code);
                          return (
                            <span 
                              key={code}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                background: '#eff6ff',
                                color: '#1e40af',
                                border: '1px solid #bfdbfe',
                                borderRadius: '16px',
                                padding: '3px 9px',
                                fontSize: '12px',
                                fontWeight: '700'
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                const newCodes = selectedCodes.filter(c => c !== code);
                                setFormData({ ...formData, shopkeeper_codes: newCodes.join(', ') });
                              }}
                            >
                              <span>{code}{skObj?.name ? ` (${skObj.name})` : ''}</span>
                              <span style={{ cursor: 'pointer', fontWeight: '900', marginLeft: '2px' }}>×</span>
                            </span>
                          );
                        });
                      })()}
                    </div>

                    <small style={{ fontSize: '11.5px', color: 'var(--color-text-light)', marginTop: '4px', display: 'block' }}>
                      Click to pick which shopkeeper(s) fulfill this product. Only assigned shopkeepers get new order alert bells.
                    </small>

                    {/* Dropdown Menu */}
                    {shopkeeperDropdownOpen && (
                      <div 
                        style={{
                          position: 'absolute',
                          top: '100%',
                          left: 0,
                          right: 0,
                          zIndex: 9999,
                          marginTop: '6px',
                          background: '#ffffff',
                          border: '1px solid var(--color-border)',
                          borderRadius: '14px',
                          boxShadow: '0 12px 28px rgba(0,0,0,0.15)',
                          maxHeight: '220px',
                          overflowY: 'auto',
                          padding: '6px'
                        }}
                      >
                        {activeShopkeepersList.length === 0 ? (
                          <div style={{ padding: '12px', fontSize: '12.5px', color: '#64748b', textAlign: 'center' }}>
                            No shopkeepers registered yet in Access Codes.
                          </div>
                        ) : (
                          activeShopkeepersList.map(sk => {
                            const cleanCode = (sk.code || '').trim().toUpperCase();
                            const selectedCodes = (formData.shopkeeper_codes || '')
                              .split(',')
                              .map(s => s.trim().toUpperCase())
                              .filter(Boolean);
                            const isSelected = selectedCodes.includes(cleanCode);

                            return (
                              <div
                                key={sk.id || sk.code}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  let nextCodes;
                                  if (isSelected) {
                                    nextCodes = selectedCodes.filter(c => c !== cleanCode);
                                  } else {
                                    nextCodes = [...selectedCodes, cleanCode];
                                  }
                                  setFormData({ ...formData, shopkeeper_codes: nextCodes.join(', ') });
                                }}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  padding: '9px 12px',
                                  borderRadius: '8px',
                                  cursor: 'pointer',
                                  background: isSelected ? '#f0fdf4' : 'transparent',
                                  transition: 'background 0.1s ease',
                                  marginBottom: '2px'
                                }}
                              >
                                <div style={{ display: 'flex', flexDirection: 'column' }}>
                                  <span style={{ fontWeight: '800', fontSize: '13px', color: isSelected ? '#15803d' : '#0f172a' }}>
                                    {cleanCode}
                                  </span>
                                  <span style={{ fontSize: '11.5px', color: '#64748b' }}>
                                    {sk.name || 'Shopkeeper Partner'} {sk.mobile ? `· ${sk.mobile}` : ''}
                                  </span>
                                </div>
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  readOnly
                                  style={{
                                    width: '18px',
                                    height: '18px',
                                    accentColor: '#16a34a',
                                    cursor: 'pointer'
                                  }}
                                />
                              </div>
                            );
                          })
                        )}
                        <div style={{
                          borderTop: '1px solid #f1f5f9',
                          paddingTop: '6px',
                          display: 'flex',
                          justifyContent: 'flex-end'
                        }}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setShopkeeperDropdownOpen(false);
                            }}
                            style={{
                              padding: '5px 12px',
                              borderRadius: '8px',
                              background: '#2563eb',
                              color: '#fff',
                              border: 'none',
                              fontSize: '11.5px',
                              fontWeight: '700',
                              cursor: 'pointer'
                            }}
                          >
                            Done
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="form-group">
                    <label>Inventory Stock (-1 for unlimited, 0 for out of stock)</label>
                    <input 
                      type="number" 
                      className="admin-input" 
                      value={formData.stock_count ?? -1} 
                      onChange={e => {
                        const val = parseInt(e.target.value);
                        setFormData({
                          ...formData, 
                          stock_count: isNaN(val) ? 0 : val,
                          is_out_of_stock: val === 0
                        });
                      }} 
                      required
                    />
                  </div>
                </>
              )}
              
              {initialTab === 'users' && (
                <>
                  <div className="form-group">
                    <label>Full Name</label>
                    <input type="text" className="admin-input" placeholder="e.g. John Doe" value={formData.name||''} onChange={e=>setFormData({...formData, name:e.target.value})} required/>
                  </div>
                  <div className="form-row">
                    <div className="form-group half">
                      <label>Phone Number</label>
                      <input type="tel" className="admin-input" placeholder="e.g. 9876543210" value={formData.phone||''} onChange={e=>setFormData({...formData, phone:e.target.value})} />
                    </div>
                    <div className="form-group half">
                      <label>Email Address</label>
                      <input type="email" className="admin-input" placeholder="john@example.com" value={formData.email||''} onChange={e=>setFormData({...formData, email:e.target.value})} />
                    </div>
                  </div>
                  <div className="form-group">
                    <label>Address</label>
                    <textarea className="admin-input" placeholder="Enter full address" value={formData.address||''} onChange={e=>setFormData({...formData, address:e.target.value})} style={{minHeight: '80px', resize: 'vertical'}} />
                  </div>
                </>
              )}

              {initialTab === 'coupons' && (
                <>
                  <div className="form-group">
                    <label>Coupon Code</label>
                    <input type="text" className="admin-input" placeholder="e.g. WELCOME50" value={formData.code||''} onChange={e=>setFormData({...formData, code:e.target.value.toUpperCase()})} style={{textTransform: 'uppercase'}} required/>
                  </div>
                  <div className="form-row">
                    <div className="form-group half">
                      <label>Discount Type</label>
                      <select className="admin-input" value={formData.discount_type||'PERCENTAGE'} onChange={e=>setFormData({...formData, discount_type:e.target.value})}>
                        <option value="PERCENTAGE">Percentage (%)</option>
                        <option value="FLAT">Flat Amount (₹)</option>
                        <option value="FREE_DELIVERY">Free Delivery</option>
                      </select>
                    </div>
                    <div className="form-group half">
                      <label>Discount Value</label>
                      <input type="number" className="admin-input" value={formData.discount_value||''} onChange={e=>setFormData({...formData, discount_value:e.target.value})} disabled={formData.discount_type === 'FREE_DELIVERY'} required={formData.discount_type !== 'FREE_DELIVERY'}/>
                    </div>
                  </div>
                  <div className="form-group">
                    <label>Minimum Order Amount (₹)</label>
                    <input type="number" className="admin-input" value={formData.min_order_amount||0} onChange={e=>setFormData({...formData, min_order_amount:e.target.value})} required/>
                  </div>
                  <div className="form-group" style={{display:'flex', gap:8, alignItems:'center'}}>
                    <input type="checkbox" id="is_active" checked={formData.is_active ?? true} onChange={e=>setFormData({...formData, is_active:e.target.checked})}/>
                    <label htmlFor="is_active" style={{margin:0, cursor: 'pointer', fontWeight: 'bold'}}>Is Active</label>
                  </div>
                </>
              )}

              {initialTab === 'banners' && (
                <div className="form-group">
                  <label>Order Index (Sort)</label>
                  <input type="number" className="admin-input" value={formData.order_index||1} onChange={e=>setFormData({...formData, order_index:parseInt(e.target.value)})} required/>
                </div>
              )}
              
              {initialTab === 'categories' && (
                <div className="form-group">
                  <label>Category Name</label>
                  <input type="text" className="admin-input" value={formData.name||''} onChange={e=>setFormData({...formData, name:e.target.value})} required/>
                </div>
              )}

              {initialTab !== 'users' && initialTab !== 'coupons' && (
                <div className="form-group">
                  <label>Upload Image {initialTab === 'banners' && !editingItem ? '(You can select multiple)' : ''}</label>
                  <div className="file-upload-box" onClick={()=>fileInputRef.current.click()} style={{border: '2px dashed var(--color-border)', padding: '24px', textAlign: 'center', borderRadius: '12px', cursor: 'pointer', background: 'var(--color-background)'}}>
                    <Upload size={24} style={{color: 'var(--color-text-light)', marginBottom: '8px'}}/>
                    <div style={{color: 'var(--color-text-light)'}}>Click to browse files</div>
                    <input type="file" multiple={initialTab === 'banners' && !editingItem} ref={fileInputRef} onChange={handleImageChange} style={{display:'none'}} accept="image/*" />
                  </div>
                  {imageFiles.length > 0 ? (
                    <div style={{display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '12px'}}>
                      {imageFiles.map((file, idx) => (
                        <div key={idx} style={{position: 'relative', width: '70px', height: '70px', border: '1px solid var(--color-border)', borderRadius: '8px', overflow: 'hidden', background: '#f9f9f9'}}>
                          <img src={URL.createObjectURL(file)} alt="preview" style={{width: '100%', height: '100%', objectFit: 'cover'}} />
                          <button type="button" onClick={(e) => {
                            e.stopPropagation();
                            const newFiles = imageFiles.filter((_, i) => i !== idx);
                            setImageFiles(newFiles);
                            if (newFiles.length === 0) setImageFile(null);
                            else setImageFile(newFiles[0]);
                          }} style={{position: 'absolute', top: '2px', right: '2px', background: 'rgba(0,0,0,0.6)', color: 'white', border: 'none', borderRadius: '50%', width: '18px', height: '18px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0}}>
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : imageFile ? (
                    <div style={{display: 'flex', alignItems: 'center', gap: '10px', marginTop: '12px'}}>
                      <div style={{position: 'relative', width: '70px', height: '70px', border: '1px solid var(--color-border)', borderRadius: '8px', overflow: 'hidden', background: '#f9f9f9'}}>
                        <img src={URL.createObjectURL(imageFile)} alt="preview" style={{width: '100%', height: '100%', objectFit: 'cover'}} />
                        <button type="button" onClick={(e) => {
                          e.stopPropagation();
                          setImageFile(null);
                        }} style={{position: 'absolute', top: '2px', right: '2px', background: 'rgba(0,0,0,0.6)', color: 'white', border: 'none', borderRadius: '50%', width: '18px', height: '18px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0}}>
                          <X size={12} />
                        </button>
                      </div>
                      <span style={{fontSize: '13px'}}>{imageFile.name}</span>
                    </div>
                  ) : null}
                </div>
              )}

              <div className="admin-modal-footer" style={{marginTop: '24px', display: 'flex', gap: '12px', justifyContent: 'flex-end'}}>
                <button type="button" className="cancel-btn" onClick={() => setIsModalOpen(false)} style={{padding: '10px 16px', border: '1px solid var(--color-border)', borderRadius: '8px', background: 'transparent', color: 'var(--color-text)', cursor: 'pointer'}}>Cancel</button>
                <button type="submit" className="submit-btn" disabled={isSubmitting} style={{padding: '10px 24px', border: 'none', borderRadius: '8px', background: '#0c831f', color: 'white', fontWeight: 'bold', cursor: 'pointer'}}>
                  {isSubmitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Barcode Camera Scanner Modal */}
      {isBarcodeScannerOpen && createPortal(
        <BarcodeScanModal
          isOpen={isBarcodeScannerOpen}
          onClose={() => setIsBarcodeScannerOpen(false)}
          onDetected={(scannedCode) => {
            setFormData(prev => ({ ...prev, barcode: scannedCode }));
            showToast(`Scanned Barcode: ${scannedCode}`, 'success');
          }}
        />,
        document.body
      )}

      {/* BESTSELLERS MANAGE CATEGORY MODAL (Screenshot 3) */}
      {selectedBestsellerCategory && createPortal(
        <div className="admin-modal-overlay" style={{ zIndex: 1000 }} onClick={() => setSelectedBestsellerCategory(null)}>
          <div 
            className="admin-modal" 
            style={{ maxWidth: '600px', width: '95%', padding: '0', overflow: 'hidden', display: 'flex', flexDirection: 'column', maxHeight: '85vh', background: 'var(--color-surface)', borderRadius: '16px' }}
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '18px 20px', borderBottom: '1px solid var(--color-border)' }}>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '700', color: 'var(--color-text)' }}>
                Manage {selectedBestsellerCategory.name}
              </h3>
              <button 
                onClick={() => setSelectedBestsellerCategory(null)}
                style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--color-text-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '28px', height: '28px' }}
              >
                ✕
              </button>
            </div>

            {/* List of Products in Category */}
            <div style={{ padding: '16px 20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {allProductsList.filter(p => p.category_id === selectedBestsellerCategory.id).length === 0 ? (
                <div style={{ textAlign: 'center', padding: '30px', color: 'var(--color-text-light)' }}>
                  No products found in this category.
                </div>
              ) : (
                allProductsList.filter(p => p.category_id === selectedBestsellerCategory.id).map(p => (
                  <div 
                    key={p.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: 'var(--color-surface)',
                      border: '1px solid var(--color-border)',
                      borderRadius: '12px',
                      padding: '12px 16px',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: 1, minWidth: 0 }}>
                      <div style={{ width: '44px', height: '44px', borderRadius: '8px', overflow: 'hidden', background: 'var(--color-surface-muted, #f8fafc)', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <img src={p.image_url} alt={p.name} style={{ width: '36px', height: '36px', objectFit: 'contain' }} />
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 }}>
                        <span style={{ fontSize: '14px', fontWeight: '700', color: 'var(--color-text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {p.name}
                        </span>
                        {p.is_bestseller && (
                          <div>
                            <span style={{ background: 'var(--color-surface-muted, #f1f5f9)', color: 'var(--color-text-light, #64748b)', padding: '2px 8px', borderRadius: '4px', fontSize: '10.5px', fontWeight: '700' }}>
                              BESTSELLER
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div style={{ marginLeft: '12px', flexShrink: 0 }}>
                      {renderToggleSwitch(!!p.is_bestseller, async () => {
                        const newVal = !p.is_bestseller;
                        setAllProductsList(prev => prev.map(item => item.id === p.id ? { ...item, is_bestseller: newVal } : item));
                        setData(prev => prev.map(item => item.id === p.id ? { ...item, is_bestseller: newVal } : item));
                        await db.products.update(p.id, { ...p, is_bestseller: newVal });
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MANUAL RIDER RE-ASSIGNMENT MODAL */}
      {reassignModalOrder && createPortal(
        <div 
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
          onClick={() => setReassignModalOrder(null)}
        >
          <div 
            style={{
              background: 'var(--color-surface, #ffffff)',
              borderRadius: '16px',
              maxWidth: '460px',
              width: '100%',
              padding: '24px',
              boxShadow: '0 20px 40px rgba(0,0,0,0.2)',
              border: '1px solid var(--color-border, #e2e8f0)',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px'
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: 'var(--color-text)' }}>
                  Re-assign Rider
                </h3>
                <p style={{ margin: '3px 0 0', fontSize: '13px', color: 'var(--color-text-light)' }}>
                  Order #{reassignModalOrder.id.slice(0, 8).toUpperCase()}
                </p>
              </div>
              <button 
                onClick={() => setReassignModalOrder(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px', color: 'var(--color-text-light)' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ fontSize: '13px', color: 'var(--color-text)' }}>
              Current Rider: <strong>{reassignModalOrder.accepted_by_rider || 'None (Unclaimed)'}</strong>
            </div>

            {/* List of active riders from access_codes */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '260px', overflowY: 'auto' }}>
              {activeRidersList.length === 0 ? (
                <div style={{ padding: '16px', textAlign: 'center', color: 'var(--color-text-light)', fontSize: '13px' }}>
                  No registered riders found in access_codes table.
                </div>
              ) : (
                activeRidersList.map(rider => {
                  const isCurrent = reassignModalOrder.accepted_by_rider === rider.code;
                  return (
                    <div 
                      key={rider.code}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '12px 14px',
                        borderRadius: '10px',
                        border: isCurrent ? '1.5px solid #0284c7' : '1px solid var(--color-border)',
                        background: isCurrent ? 'rgba(2, 132, 199, 0.08)' : 'var(--color-surface-muted, #f8fafc)'
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--color-text)' }}>
                          {rider.name || 'Rider'} ({rider.code})
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--color-text-light)' }}>
                          {rider.mobile || 'No Mobile'} {rider.vehicle_no ? `• ${rider.vehicle_no}` : ''}
                        </div>
                      </div>

                      <button
                        disabled={isAssigningRider || isCurrent}
                        onClick={() => handleAssignRider(reassignModalOrder.id, rider.code)}
                        style={{
                          background: isCurrent ? '#94a3b8' : '#0284c7',
                          color: '#ffffff',
                          border: 'none',
                          padding: '6px 14px',
                          borderRadius: '8px',
                          fontSize: '12px',
                          fontWeight: 700,
                          cursor: isCurrent ? 'default' : 'pointer'
                        }}
                      >
                        {isCurrent ? 'Assigned' : 'Assign'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Action buttons */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--color-border)', paddingTop: '14px', marginTop: '4px' }}>
              <button
                type="button"
                disabled={isAssigningRider || !reassignModalOrder.accepted_by_rider}
                onClick={() => handleAssignRider(reassignModalOrder.id, null)}
                style={{
                  background: 'rgba(239, 68, 68, 0.1)',
                  color: '#dc2626',
                  border: '1px solid rgba(239, 68, 68, 0.25)',
                  padding: '8px 14px',
                  borderRadius: '8px',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: !reassignModalOrder.accepted_by_rider ? 'not-allowed' : 'pointer'
                }}
              >
                Unassign (Make Unclaimed)
              </button>

              <button
                type="button"
                onClick={() => setReassignModalOrder(null)}
                style={{
                  background: 'var(--color-surface-muted, #f1f5f9)',
                  color: 'var(--color-text)',
                  border: '1px solid var(--color-border)',
                  padding: '8px 16px',
                  borderRadius: '8px',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MANUAL SHOPKEEPER REASSIGN MODAL */}
      {reassignShopkeeperModalOrder && createPortal(
        <div 
          className="admin-modal-overlay" 
          style={{ zIndex: 1100 }} 
          onClick={() => !isAssigningShopkeeper && setReassignShopkeeperModalOrder(null)}
        >
          <div 
            className="admin-modal" 
            style={{ maxWidth: '440px', width: '92%', padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: 'var(--color-text)' }}>
                  Assign / Change Shopkeeper
                </h3>
                <p style={{ margin: '4px 0 0 0', fontSize: '12.5px', color: 'var(--color-text-light)' }}>
                  Order #{reassignShopkeeperModalOrder.id.slice(0, 8).toUpperCase()}
                </p>
              </div>
              <button 
                onClick={() => setReassignShopkeeperModalOrder(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px', color: 'var(--color-text-light)' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ fontSize: '13px', color: 'var(--color-text)' }}>
              Current Shopkeeper: <strong>{reassignShopkeeperModalOrder.accepted_by_shopkeeper || 'None (Pending Acceptance)'}</strong>
            </div>

            {/* List of active shopkeepers from access_codes */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '260px', overflowY: 'auto' }}>
              {activeShopkeepersList.length === 0 ? (
                <div style={{ padding: '16px', textAlign: 'center', color: 'var(--color-text-light)', fontSize: '13px' }}>
                  No registered shopkeepers found in access_codes table.
                </div>
              ) : (
                activeShopkeepersList.map(shopkeeper => {
                  const isCurrent = reassignShopkeeperModalOrder.accepted_by_shopkeeper === shopkeeper.code;
                  return (
                    <div 
                      key={shopkeeper.code}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '12px 14px',
                        borderRadius: '10px',
                        border: isCurrent ? '1.5px solid #15803d' : '1px solid var(--color-border)',
                        background: isCurrent ? 'rgba(21, 128, 61, 0.08)' : 'var(--color-surface-muted, #f8fafc)'
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--color-text)' }}>
                          {shopkeeper.name || 'Shopkeeper'} ({shopkeeper.code})
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--color-text-light)' }}>
                          {shopkeeper.mobile || 'No Mobile'}
                        </div>
                      </div>

                      <button
                        disabled={isAssigningShopkeeper || isCurrent}
                        onClick={() => handleAssignShopkeeper(reassignShopkeeperModalOrder.id, shopkeeper.code)}
                        style={{
                          background: isCurrent ? '#94a3b8' : '#15803d',
                          color: '#ffffff',
                          border: 'none',
                          padding: '6px 14px',
                          borderRadius: '8px',
                          fontSize: '12px',
                          fontWeight: 700,
                          cursor: isCurrent ? 'default' : 'pointer'
                        }}
                      >
                        {isCurrent ? 'Assigned' : 'Assign'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Action buttons */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--color-border)', paddingTop: '14px', marginTop: '4px' }}>
              <button
                type="button"
                disabled={isAssigningShopkeeper || !reassignShopkeeperModalOrder.accepted_by_shopkeeper}
                onClick={() => handleAssignShopkeeper(reassignShopkeeperModalOrder.id, null)}
                style={{
                  background: 'rgba(239, 68, 68, 0.1)',
                  color: '#dc2626',
                  border: '1px solid rgba(239, 68, 68, 0.25)',
                  padding: '8px 14px',
                  borderRadius: '8px',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: !reassignShopkeeperModalOrder.accepted_by_shopkeeper ? 'not-allowed' : 'pointer'
                }}
              >
                Unassign (Re-open Claim)
              </button>

              <button
                type="button"
                onClick={() => setReassignShopkeeperModalOrder(null)}
                style={{
                  background: 'var(--color-surface-muted, #f1f5f9)',
                  color: 'var(--color-text)',
                  border: '1px solid var(--color-border)',
                  padding: '8px 16px',
                  borderRadius: '8px',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
export default AdminDashboard;
