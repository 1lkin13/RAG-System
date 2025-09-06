const DIM = 768;

const generateEmbedding = (text) => {
    // Pseudo embedding: hərflərə görə 768 ölçülü vector
    return new Array(DIM).fill(0).map((_, i) => (text.charCodeAt(i % text.length) || 0) / 255);
  };
  
  module.exports = { generateEmbedding, DIM };
  