import { useEffect, useId, useRef, useState } from 'react';
import PetlyIcon from '../../../../components/PetlyIcon';
import { mediaUrl } from '../../../../services/http';

type Props = {
  title: string;
  file: File | null;
  stored?: string | null;
  removing?: boolean;
  required?: boolean;
  removeLabel: string;
  maxMb: number;
  error?: string;
  inputRef?: (element: HTMLInputElement | null) => void;
  onSelect: (file: File | null) => void;
  onRemove: () => void;
};

export default function SelectorImagen({
  title,
  file,
  stored,
  removing,
  required = false,
  removeLabel,
  maxMb,
  error,
  inputRef,
  onSelect,
  onRemove,
}: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ file: File; url: string } | null>(null);

  useEffect(() => {
    if (
      !file ||
      !['image/jpeg', 'image/png'].includes(file.type) ||
      file.size > maxMb * 1024 * 1024
    )
      return;
    const url = URL.createObjectURL(file);
    setPreview({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file, maxMb]);

  const image =
    file && preview?.file === file
      ? preview.url
      : !file && !removing
        ? mediaUrl(stored)
        : undefined;
  const descriptions = [`${id}-help`, file && `${id}-selection`, error && `${id}-error`]
    .filter(Boolean)
    .join(' ');
  return (
    <div className="shelter-image-selector">
      <label htmlFor={id}>{title}</label>
      <div
        className="pet-vet-dropzone"
        onDragOver={event => event.preventDefault()}
        onDrop={event => {
          event.preventDefault();
          if (input.current?.matches(':disabled')) return;
          const dropped = event.dataTransfer.files.item(0);
          if (!dropped) return;
          if (input.current) input.current.value = '';
          onSelect(dropped);
        }}
      >
        <input
          ref={element => {
            input.current = element;
            inputRef?.(element);
          }}
          id={id}
          type="file"
          accept="image/jpeg,image/png"
          required={required && !file}
          aria-required={required}
          aria-describedby={descriptions}
          aria-invalid={Boolean(error)}
          onChange={event => onSelect(event.target.files?.[0] ?? null)}
        />
        <PetlyIcon name="upload" />
        <span id={`${id}-selection`} aria-hidden={!file}>
          {file?.name ?? 'Seleccionar o arrastrar imagen'}
        </span>
        <small id={`${id}-help`}>JPEG o PNG · Máximo {maxMb} MB</small>
      </div>
      {(image || file) && (
        <div className="pet-vet-preview">
          {image && <img src={image} alt={`Vista previa: ${title.toLowerCase()}`} />}
          <button
            type="button"
            className="secondary"
            onClick={() => {
              if (input.current) input.current.value = '';
              onRemove();
            }}
          >
            {removeLabel}
          </button>
        </div>
      )}
      {error && (
        <p className="shelter-field-error" id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
