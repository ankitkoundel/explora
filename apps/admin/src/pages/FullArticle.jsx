import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import axios from "axios";

const FullArticle = () => {
  const { id } = useParams();
  const [article, setArticle] = useState(null);

  useEffect(() => {
    axios.get(`http://localhost:5000/api/news/${id}`)
      .then(res => setArticle(res.data))
      .catch(err => console.error("Failed to fetch article:", err));
  }, [id]);

  if (!article) return <div>Loading full article...</div>;

  return (
    <div className="full-article">
      <h2>{article.title}</h2>
      <img src={`http://localhost:5000/uploads/${article.image}`} alt={article.title} style={{ maxWidth: '100%' }} />
      <p><strong>Summary:</strong> {article.summary}</p>
      <p><strong>Source:</strong> {article.source}</p>
      <div className="article-content">
        <strong>Full Article:</strong>
        <p>{article.fullArticle}</p>
      </div>
    </div>
  );
};

export default FullArticle;
