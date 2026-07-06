import React, { useState } from 'react';

const NewsUploadForm = () => {
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [image, setImage] = useState(null);
  const [category, setCategory] = useState('');
  const [readMoreUrl, setReadMoreUrl] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    console.log({
      title,
      summary,
      image,
      category,
      readMoreUrl
    });
    alert('News submitted!');
  };

  return (
    <form onSubmit={handleSubmit} style={styles.form}>
      <h3 style={styles.heading}>Upload News Article</h3>

      <label style={styles.label}>Title</label>
      <input
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Enter news title"
        style={styles.input}
        required
      />

      <label style={styles.label}>Summary</label>
      <textarea
        value={summary}
        onChange={(e) => setSummary(e.target.value)}
        placeholder="Enter a short summary (max 60 words)"
        style={styles.textarea}
        required
      />

      <label style={styles.label}>Image</label>
      <input
        type="file"
        onChange={(e) => setImage(e.target.files[0])}
        style={styles.input}
      />

      <label style={styles.label}>Category</label>
      <select
        value={category}
        onChange={(e) => setCategory(e.target.value)}
        style={styles.input}
        required
      >
        <option value="">Select category</option>
        <option value="world">World</option>
        <option value="technology">Technology</option>
        <option value="science">Science</option>
        <option value="fashion">Fashion</option>
        <option value="food">Food</option>
      </select>

      <label style={styles.label}>Read More URL</label>
      <input
        type="url"
        value={readMoreUrl}
        onChange={(e) => setReadMoreUrl(e.target.value)}
        placeholder="https://example.com/article"
        style={styles.input}
      />

      <button type="submit" style={styles.button}>
        Submit News
      </button>
    </form>
  );
};

const styles = {
  form: {
    maxWidth: '600px',
    margin: 'auto',
    padding: '30px',
    borderRadius: '12px',
    background: '#f9f9f9',
    boxShadow: '0 0 12px rgba(0,0,0,0.1)'
  },
  heading: {
    textAlign: 'center',
    marginBottom: '20px'
  },
  label: {
    display: 'block',
    marginBottom: '5px',
    marginTop: '15px'
  },
  input: {
    width: '100%',
    padding: '10px',
    borderRadius: '6px',
    border: '1px solid #ccc',
    fontSize: '16px'
  },
  textarea: {
    width: '100%',
    height: '100px',
    padding: '10px',
    borderRadius: '6px',
    border: '1px solid #ccc',
    fontSize: '16px'
  },
  button: {
    width: '100%',
    padding: '12px',
    marginTop: '20px',
    backgroundColor: '#007bff',
    color: 'white',
    fontWeight: 'bold',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer'
  }
};

export default NewsUploadForm;
