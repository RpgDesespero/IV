// Gerador oficial de PIX Copia e Cola (BR Code / EMVCo - Banco Central do Brasil)
window.PixGenerator = (function () {
  function removeAccents(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9\s\-]/g, '')
      .trim();
  }

  function emvField(id, value) {
    const str = String(value);
    const len = String(str.length).padStart(2, '0');
    return `${id}${len}${str}`;
  }

  function crc16(payload) {
    let crc = 0xffff;
    for (let i = 0; i < payload.length; i++) {
      crc ^= payload.charCodeAt(i) << 8;
      for (let j = 0; j < 8; j++) {
        if ((crc & 0x8000) !== 0) {
          crc = ((crc << 1) ^ 0x1021) & 0xffff;
        } else {
          crc = (crc << 1) & 0xffff;
        }
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }

  function generate({ key, beneficiary, city, amount, txid, customPayload }) {
    if (customPayload && customPayload.trim().length > 20) {
      return customPayload.trim();
    }
    const cleanKey = String(key || '').trim();
    if (!cleanKey || cleanKey === 'DEFINIR-CHAVE-PIX-NO-ADMIN') {
      return '';
    }

    const cleanName = removeAccents(beneficiary || 'DANIEL BRASIL').slice(0, 25).toUpperCase() || 'ORGANIZACAO';
    const cleanCity = removeAccents(city || 'BRASIL').slice(0, 15).toUpperCase() || 'BRASIL';
    const cleanTxid = String(txid || 'MESAOIV').replace(/[^a-zA-Z0-9]/g, '').slice(0, 25) || 'MESAOIV';
    const formattedAmount = Number(amount) > 0 ? Number(amount).toFixed(2) : null;

    const gui = emvField('00', 'br.gov.bcb.pix');
    const keyField = emvField('01', cleanKey);
    const merchantAccount = emvField('26', gui + keyField);

    let payload = '';
    payload += emvField('00', '01'); // Payload Format Indicator
    payload += merchantAccount; // Merchant Account Information
    payload += emvField('52', '0000'); // Merchant Category Code
    payload += emvField('53', '986'); // Currency (BRL)
    if (formattedAmount) {
      payload += emvField('54', formattedAmount); // Transaction Amount
    }
    payload += emvField('58', 'BR'); // Country Code
    payload += emvField('59', cleanName); // Merchant Name
    payload += emvField('60', cleanCity); // Merchant City
    payload += emvField('62', emvField('05', cleanTxid)); // Additional Data Field (TXID)
    payload += '6304'; // CRC16 header

    return payload + crc16(payload);
  }

  return { generate };
})();
